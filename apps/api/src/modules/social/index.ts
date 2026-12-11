import { timingSafeEqual } from "node:crypto";
import { CardFormatSchema, CardVariantSchema, EnqueueBodySchema, SocialPostStateSchema } from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import sharp from "sharp";
import { z } from "zod";
import { etagMatches } from "../../lib/http-cache";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import { silentLog } from "../images/deps";
import { REHBER_KINDS } from "./data";
import { buildJobs } from "./jobs";
import { clickStats, publicBase, recordClick, resolveCode } from "./links";
import { approvePost, cancelPost, enqueuePost, getPost, listPosts, mediaUrl, publishDue } from "./queue";
import { CardNotFound, renderCardCached } from "./render";
import { buildStoryShare } from "./share";
import { countSubscribers, handleInbound, verifySignature } from "./subscribers";
import type { CardFormat, SocialDeps, SocialSubject } from "./types";

export * from "./captions";
export * from "./compose";
export * from "./data";
export * from "./jobs";
export * from "./links";
export * from "./queue";
export * from "./render";
export * from "./share";
export * from "./subscribers";
export type { SocialDeps, SocialSubject } from "./types";

/** Test/dev seams (platform HTTP, photo loader, cache dir); production leaves this empty. */
let overrides: Partial<Pick<SocialDeps, "loadPhoto" | "fetch" | "cacheDir">> = {};
export function setSocialOverrides(o: typeof overrides): void {
  overrides = o;
}

const FILE_RE = /^([0-9A-Za-z_-]{1,40})\.(png|jpg)$/;
const noStore = "no-store";

const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = (): SocialDeps => ({
    db: app.ada,
    config: app.config,
    clock: systemClock,
    log: app.log ?? silentLog,
    ...overrides,
  });
  const rl = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute" } } });
  const err = (reply: FastifyReply, status: number, code: string, message: string) =>
    reply.status(status).header("cache-control", noStore).send({ error: { code, message } });

  // ------------------------------------------------------------------ /og card routes
  async function sendCard(
    req: FastifyRequest,
    reply: FastifyReply,
    subject: SocialSubject,
    file: string,
    q: { f?: string; v?: string },
    defFmt: CardFormat,
  ) {
    const m = FILE_RE.exec(file);
    if (!m) return err(reply, 404, "not_found", "Unknown card file");
    const fmt = CardFormatSchema.safeParse(q.f ?? defFmt);
    const variant = CardVariantSchema.safeParse(
      q.v ?? (fmt.success && fmt.data === "story" ? "dark" : "light"),
    );
    if (!fmt.success || !variant.success)
      return err(reply, 400, "bad_request", "f must be story|portrait|square|og and v light|dark");
    try {
      const r = await renderCardCached(deps(), subject, fmt.data, variant.data);
      const ext = m[2] as "png" | "jpg";
      const etag = `"${r.hash}${ext === "jpg" ? "-j" : ""}"`;
      const cc = r.degraded
        ? "public, max-age=60"
        : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";
      if (etagMatches(req.headers["if-none-match"] as string | undefined, etag))
        return reply.status(304).header("etag", etag).header("cache-control", cc).send();
      const body =
        ext === "jpg"
          ? await sharp(r.png)
              .flatten({ background: "#ffffff" }) // ada-allow-color
              .jpeg({ quality: 90, mozjpeg: true })
              .toBuffer()
          : r.png;
      return reply
        .header("content-type", ext === "jpg" ? "image/jpeg" : "image/png")
        .header("cache-control", cc)
        .header("etag", etag)
        .header("x-content-type-options", "nosniff")
        .header("cross-origin-resource-policy", "cross-origin")
        .header("content-disposition", "inline")
        .send(body);
    } catch (e) {
      if (e instanceof CardNotFound)
        return err(reply, 404, "not_found", "Nothing to render for this subject");
      req.log.error({ err: e }, "card render failed");
      return err(reply, 500, "render_failed", "Card could not be rendered");
    }
  }
  const cardQuery = z.object({ f: z.string().max(10).optional(), v: z.string().max(10).optional() });
  const stripExt = (f: string) => f.replace(/\.(png|jpg)$/, "");

  for (const kind of ["story", "article"] as const) {
    app.get(
      `/og/${kind}/:file`,
      {
        ...rl(120),
        schema: {
          tags: ["social"],
          summary: `Branded ${kind} card (PNG/JPG)`,
          params: z.object({ file: z.string().max(60) }),
          querystring: cardQuery,
        },
      },
      (req, reply) =>
        sendCard(req, reply, { kind, ref: stripExt(req.params.file) }, req.params.file, req.query, "og"),
    );
  }
  app.get(
    "/og/category/:file",
    {
      ...rl(120),
      schema: {
        tags: ["social"],
        summary: "Category hub card",
        params: z.object({ file: z.string().max(60) }),
        querystring: cardQuery,
      },
    },
    (req, reply) =>
      sendCard(
        req,
        reply,
        { kind: "category", slug: stripExt(req.params.file) },
        req.params.file,
        req.query,
        "og",
      ),
  );
  app.get(
    "/og/rehber/:file",
    {
      ...rl(120),
      schema: {
        tags: ["social"],
        summary: "Rehber (services) card",
        params: z.object({ file: z.string().max(60) }),
        querystring: cardQuery,
      },
    },
    (req, reply) => {
      const kind = stripExt(req.params.file);
      if (!REHBER_KINDS.includes(kind)) return err(reply, 404, "not_found", "Unknown rehber kind");
      return sendCard(
        req,
        reply,
        { kind: "rehber", rehber: kind as never },
        req.params.file,
        req.query,
        "og",
      );
    },
  );
  app.get(
    "/og/digest/:file",
    {
      ...rl(60),
      schema: {
        tags: ["social"],
        summary: "Digest carousel slide (portrait)",
        params: z.object({ file: z.string().max(40) }),
        querystring: cardQuery.extend({
          date: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
        }),
      },
    },
    (req, reply) => {
      const m = /^(morning|evening)-(cover|cta|\d)\.(png|jpg)$/.exec(req.params.file);
      if (!m) return err(reply, 404, "not_found", "Unknown digest slide");
      const slide = m[2] === "cover" || m[2] === "cta" ? m[2] : Number(m[2]);
      return sendCard(
        req,
        reply,
        {
          kind: "digest",
          edition: m[1] as "morning" | "evening",
          ...(req.query.date ? { date: req.query.date } : {}),
          slide,
        },
        `x.${m[3]}`,
        { ...req.query, f: "portrait" },
        "portrait",
      );
    },
  );

  // ------------------------------------------------------------------ /l/:code short link
  app.get(
    "/l/:code",
    {
      ...rl(300),
      schema: {
        tags: ["social"],
        summary: "Short link redirect (302, click counted without IP/UA)",
        params: z.object({ code: z.string().max(16) }),
      },
    },
    (req, reply) => {
      const d = deps();
      const r = resolveCode(d, req.params.code);
      if (!r)
        return reply
          .status(302)
          .header("cache-control", noStore)
          .header("location", `${publicBase(d)}/`)
          .send();
      try {
        recordClick(d, r, { userAgent: req.headers["user-agent"], referrer: req.headers.referer });
      } catch (e) {
        req.log.warn({ err: e }, "click not recorded");
      }
      return reply
        .status(302)
        .header("cache-control", noStore)
        .header("location", r.target)
        .header("referrer-policy", "origin")
        .send();
    },
  );

  // ------------------------------------------------------------------ share endpoint for the apps
  app.get(
    "/v1/stories/:ref/share",
    {
      ...rl(60),
      schema: {
        tags: ["social"],
        summary: "Share kit: cards, tracked links, WhatsApp text, Facebook URL, Instagram caption",
        params: z.object({ ref: z.string().min(4).max(40) }),
        querystring: z.object({ lang: z.enum(["tr", "en"]).default("tr") }),
      },
    },
    (req, reply) => {
      const out = buildStoryShare(deps(), req.params.ref, req.query.lang);
      if (!out) return err(reply, 404, "not_found", "Story not found");
      return reply.header("cache-control", "public, max-age=60").send(out);
    },
  );

  // ------------------------------------------------------------------ admin (Bearer ADA_ADMIN_TOKEN)
  const adminOk = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const token = app.config.ADA_ADMIN_TOKEN;
    if (!token) {
      void err(reply, 503, "admin_disabled", "ADA_ADMIN_TOKEN is not configured");
      return false;
    }
    const got = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const a = Buffer.from(got);
    const b = Buffer.from(token);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      void err(reply, 401, "unauthorized", "Admin token required");
      return false;
    }
    return true;
  };
  app.get(
    "/admin/social/posts",
    {
      schema: {
        tags: ["admin"],
        querystring: z.object({
          state: SocialPostStateSchema.optional(),
          limit: z.coerce.number().int().min(1).max(500).default(100),
        }),
      },
    },
    (req, reply) => {
      if (!adminOk(req, reply)) return;
      return reply.header("cache-control", noStore).send({
        items: listPosts(deps(), req.query),
        dryRun: app.config.ADA_DRY_RUN_SOCIAL,
        whatsappSubscribers: countSubscribers(deps()),
      });
    },
  );
  app.post("/admin/social/posts", { schema: { tags: ["admin"], body: EnqueueBodySchema } }, (req, reply) => {
    if (!adminOk(req, reply)) return;
    try {
      const b = req.body;
      const post = enqueuePost(deps(), {
        channel: b.channel as never,
        format: b.format,
        subjectKind: b.subjectKind,
        subjectId: b.subjectId ?? null,
        kind: b.kind as never,
        scheduledFor: b.scheduledFor ?? null,
        caption: b.caption,
      });
      return reply.status(201).header("cache-control", noStore).send(post);
    } catch (e) {
      return err(reply, 400, "bad_request", (e as Error).message);
    }
  });
  const idParam = z.object({ id: z.string().min(10).max(40) });
  app.post(
    "/admin/social/posts/:id/approve",
    { schema: { tags: ["admin"], params: idParam } },
    (req, reply) => {
      if (!adminOk(req, reply)) return;
      try {
        return reply.header("cache-control", noStore).send(approvePost(deps(), req.params.id, "admin"));
      } catch (e) {
        return err(reply, 409, "conflict", (e as Error).message);
      }
    },
  );
  app.post(
    "/admin/social/posts/:id/cancel",
    { schema: { tags: ["admin"], params: idParam } },
    (req, reply) => {
      if (!adminOk(req, reply)) return;
      try {
        return reply.header("cache-control", noStore).send(cancelPost(deps(), req.params.id));
      } catch (e) {
        return err(reply, 409, "conflict", (e as Error).message);
      }
    },
  );
  app.post("/admin/social/publish-due", { schema: { tags: ["admin"] } }, async (req, reply) => {
    if (!adminOk(req, reply)) return;
    return reply.header("cache-control", noStore).send({ processed: await publishDue(deps()) });
  });
  app.get("/admin/social/posts/:id/media", { schema: { tags: ["admin"], params: idParam } }, (req, reply) => {
    if (!adminOk(req, reply)) return;
    const p = getPost(deps(), req.params.id);
    if (!p) return err(reply, 404, "not_found", "Post not found");
    const subj: SocialSubject | null =
      p.subjectKind === "story" && p.subjectId ? { kind: "story", ref: p.subjectId } : null;
    return reply.header("cache-control", noStore).send({
      post: p,
      cards: subj
        ? (["story", "portrait", "square", "og"] as const).map((f) => ({
            format: f,
            url: mediaUrl(deps(), subj, f, "png"),
          }))
        : [],
    });
  });
  app.get(
    "/admin/social/clicks",
    {
      schema: {
        tags: ["admin"],
        querystring: z.object({
          from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        }),
      },
    },
    (req, reply) => {
      if (!adminOk(req, reply)) return;
      return reply
        .header("cache-control", noStore)
        .send({ items: clickStats(deps(), req.query.from, req.query.to) });
    },
  );

  // ------------------------------------------------------------------ WhatsApp webhook (verify + STOP handling)
  await app.register(async (wh) => {
    wh.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) =>
      done(null, body),
    );
    wh.get(
      "/webhooks/whatsapp",
      {
        schema: {
          tags: ["social"],
          querystring: z.object({
            "hub.mode": z.string().optional(),
            "hub.verify_token": z.string().optional(),
            "hub.challenge": z.string().max(200).optional(),
          }),
        },
      },
      (req, reply) => {
        const tok = app.config.WHATSAPP_VERIFY_TOKEN;
        const q = req.query as Record<string, string | undefined>;
        if (tok && q["hub.mode"] === "subscribe" && q["hub.verify_token"] === tok)
          return reply
            .header("cache-control", noStore)
            .type("text/plain")
            .send(q["hub.challenge"] ?? "");
        return err(reply, 403, "forbidden", "Verification failed");
      },
    );
    wh.post("/webhooks/whatsapp", { ...rl(300) }, async (req, reply) => {
      const raw = typeof req.body === "string" ? req.body : "";
      const secret = app.config.META_APP_SECRET;
      if (secret) {
        if (!verifySignature(raw, req.headers["x-hub-signature-256"] as string | undefined, secret))
          return err(reply, 401, "bad_signature", "Invalid signature");
      } else if (app.config.NODE_ENV === "production")
        return err(reply, 503, "not_configured", "META_APP_SECRET missing");
      let payload: {
        entry?: {
          changes?: { value?: { messages?: { from: string; type: string; text?: { body: string } }[] } }[];
        }[];
      } = {};
      try {
        payload = JSON.parse(raw) as typeof payload;
      } catch {
        return err(reply, 400, "bad_request", "Invalid JSON");
      }
      const d = deps();
      for (const e of payload.entry ?? [])
        for (const c of e.changes ?? [])
          for (const m of c.value?.messages ?? []) {
            if (m.type !== "text" || !m.text?.body) continue;
            const r = handleInbound(d, m.from, m.text.body);
            if (
              r.reply &&
              app.config.WHATSAPP_PHONE_NUMBER_ID &&
              app.config.WHATSAPP_ACCESS_TOKEN &&
              !app.config.ADA_DRY_RUN_SOCIAL
            ) {
              try {
                const url = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? "v27.0"}/${app.config.WHATSAPP_PHONE_NUMBER_ID}/messages`;
                await (d.fetch ?? fetch)(url, {
                  method: "POST",
                  headers: {
                    authorization: `Bearer ${app.config.WHATSAPP_ACCESS_TOKEN}`,
                    "content-type": "application/json",
                  },
                  body: JSON.stringify({
                    messaging_product: "whatsapp",
                    to: m.from,
                    type: "text",
                    text: { body: r.reply },
                  }),
                });
              } catch (e2) {
                req.log.warn({ err: e2 }, "whatsapp reply failed");
              }
            }
          }
      return reply.header("cache-control", noStore).send({ ok: true });
    });
  });

  // ------------------------------------------------------------------ autopilot scheduler (Europe/Nicosia)
  const scheduler = new Scheduler({
    onError: (name, e) => app.log.error({ err: e, job: name }, "social job failed"),
  });
  for (const j of buildJobs(deps)) scheduler.add(j);
  if (app.config.NODE_ENV !== "test" && process.env.ADA_SOCIAL_AUTOPILOT !== "0")
    app.addHook("onReady", async () => scheduler.start());
  app.addHook("onClose", async () => scheduler.stop(2_000));
};

export default plugin;
