import { createHash } from "node:crypto";
import {
  AskRequestSchema,
  AskResponseSchema,
  createTranslator,
  type Digest,
  DigestParamsSchema,
  DigestQuerySchema,
  DigestSchema,
  ReportAckSchema,
  ReportCreateSchema,
  resolveLocale,
} from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { sendCacheable } from "../../lib/http-cache";
import { rateLimitRoute } from "../../lib/rate-limit";
import { systemClock } from "../../lib/time";
import { answerAsk } from "./ask";
import { buildDigest, currentEdition, type DigestRow, type Edition, getDigest, kktcDate } from "./digest";
import { recordReport } from "./reports";
import { wordCount } from "./text";
import type { AiDeps } from "./types";

const DEV_SALT = "ada-dev-report-salt-not-for-production";
const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const building = new Map<string, Promise<DigestRow>>();

function toDigest(deps: AiDeps, row: DigestRow, locale: string): Digest {
  const t = createTranslator(locale);
  const edition = row.edition as Edition;
  const items = row.items.map((it) => {
    const s = deps.db.sqlite
      .prepare("SELECT slug, source_count FROM stories WHERE short_id = ?")
      .get(it.storyShortId) as { slug: string; source_count: number } | undefined;
    return {
      storyShortId: it.storyShortId,
      path: `/haber/${s?.slug ?? "haber"}-${it.storyShortId}`,
      headline: it.headline,
      line: it.line,
      sourceCount: Math.max(1, s?.source_count ?? 1),
    };
  });
  return {
    id: row.id,
    date: row.date,
    edition,
    title: row.title,
    state: "ok",
    aiLabel: t("ai.summaryLabel"),
    script: row.script,
    locale: "tr-TR",
    estimatedSeconds: Math.round(wordCount(row.script) / 2.5),
    items,
    whatsappText: row.whatsappText,
    publishedAt: row.publishedAt ?? row.updatedAt,
    path: `/ozet/${row.date}/${edition === "morning" ? "sabah" : "aksam"}`,
  };
}

async function ensureDigest(deps: AiDeps, date: string, edition: Edition): Promise<DigestRow | null> {
  const existing = getDigest(deps, date, edition);
  if (existing?.state === "published") return existing;
  if (existing?.state === "withdrawn" || date !== kktcDate(deps.clock.now())) return null;
  const key = `${date}:${edition}`;
  let p = building.get(key);
  if (!p) {
    p = buildDigest(deps, date, edition).finally(() => building.delete(key));
    building.set(key, p);
  }
  const row = await p;
  return row.state === "published" ? row : null;
}

const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = (): AiDeps => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });

  app.post(
    "/v1/ask",
    {
      ...rateLimitRoute("ai"),
      schema: {
        tags: ["ai"],
        summary: "Haberlere Sor: answers only from stored headlines/excerpts, with citations",
        // consent is checked in the handler so a missing flag is 403 consent_required (not 400)
        body: AskRequestSchema.extend({ consent: z.boolean() }),
        response: { 200: AskResponseSchema, 403: ErrorSchema },
      },
    },
    async (req, reply) => {
      if (req.body.consent !== true)
        return reply.status(403).send({
          error: {
            code: "consent_required",
            message: "Consent is required before a question is processed.",
          },
        });
      const res = await answerAsk(deps(), { ...req.body, consent: true });
      return reply.header("cache-control", "no-store").send(res);
    },
  );

  app.get(
    "/v1/digest/today",
    {
      schema: {
        tags: ["ai"],
        querystring: DigestQuerySchema,
        response: { 200: DigestSchema, 404: ErrorSchema },
      },
    },
    async (req, reply) => {
      const d = deps();
      const today = kktcDate(d.clock.now());
      const edition = req.query.edition ?? currentEdition(d.clock.now());
      let row = await ensureDigest(d, today, edition);
      if (!row && !req.query.edition)
        row = await ensureDigest(d, today, edition === "morning" ? "evening" : "morning");
      if (!row) {
        const latest = d.db.sqlite
          .prepare(
            "SELECT date, edition FROM digests WHERE state = 'published' ORDER BY date DESC, edition DESC LIMIT 1",
          )
          .get() as { date: string; edition: Edition } | undefined;
        row = latest ? getDigest(d, latest.date, latest.edition) : null;
      }
      if (!row) return reply.status(404).send({ error: { code: "not_found", message: "No digest yet." } });
      return sendCacheable(req, reply, toDigest(d, row, resolveLocale(req.headers["accept-language"])), {
        maxAge: 60,
        sMaxAge: 300,
        staleWhileRevalidate: 600,
      });
    },
  );

  app.get(
    "/v1/digest/:date/:edition",
    {
      schema: { tags: ["ai"], params: DigestParamsSchema, response: { 200: DigestSchema, 404: ErrorSchema } },
    },
    async (req, reply) => {
      const d = deps();
      const row = await ensureDigest(d, req.params.date, req.params.edition);
      if (!row) return reply.status(404).send({ error: { code: "not_found", message: "Digest not found." } });
      const past = req.params.date < kktcDate(d.clock.now());
      return sendCacheable(
        req,
        reply,
        toDigest(d, row, resolveLocale(req.headers["accept-language"])),
        past ? { maxAge: 3600, sMaxAge: 86_400, immutable: true } : { maxAge: 60, sMaxAge: 300 },
      );
    },
  );

  app.post(
    "/v1/reports",
    {
      ...rateLimitRoute("write"),
      schema: { tags: ["ai"], body: ReportCreateSchema, response: { 200: ReportAckSchema } },
    },
    async (req) => {
      // Daily-salted hash only: no IP or device is stored; the same person cannot report the same target twice.
      const day = new Date().toISOString().slice(0, 10);
      const actorHash = createHash("sha256")
        .update(`${req.ip}|${process.env.ADA_ANALYTICS_SECRET ?? DEV_SALT}|${day}`)
        .digest("hex");
      const out = recordReport(deps(), req.body, actorHash);
      return { id: out.id, receivedAt: out.receivedAt };
    },
  );
};

export default plugin;
