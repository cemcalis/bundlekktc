import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { etagMatches } from "../../lib/http-cache";
import { verifyImageParams } from "../../lib/image-sign";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import { silentLog } from "./deps";
import { getImageService, type ImageRow, type ImageService, VariantError } from "./service";
import { imageSecretOf, verifyVariant } from "./sign";
import { type ImageFormat, isWidth, MIME, parseFormat, snapWidth } from "./sizes";

export { DiskImageCache } from "./disk-cache";
export { computeImageMeta, renderVariant } from "./process";
export * from "./quality";
export * from "./service";
export { signVariant, variantUrl, verifyVariant } from "./sign";
export { IMAGE_WIDTHS } from "./sizes";
export { sniffImage } from "./sniff";

const FALLBACK_CC = "public, max-age=120";
const err = (reply: FastifyReply, status: number, code: string, message: string, cc = "no-store") =>
  reply
    .status(status)
    .header("cache-control", cc)
    .header("x-ada-image", "fallback")
    .send({ error: { code, message } });

async function respond(
  req: FastifyRequest,
  reply: FastifyReply,
  svc: ImageService,
  row: ImageRow,
  w: number,
  fmt: ImageFormat,
) {
  if (row.purged) return err(reply, 410, "gone", "Image removed", "public, max-age=300");
  if (!row.servable) return err(reply, 404, "not_found", "Image not available", FALLBACK_CC);
  const inm = req.headers["if-none-match"];
  const cached = await svc.peek(row, w, fmt);
  const base = (etag: string, size: number, mtime: number) =>
    reply
      .header("content-type", MIME[fmt])
      .header("cache-control", "public, max-age=31536000, immutable")
      .header("etag", etag)
      .header("last-modified", new Date(mtime).toUTCString())
      .header("x-content-type-options", "nosniff")
      .header("cross-origin-resource-policy", "cross-origin")
      .header("content-disposition", "inline")
      .header("content-length", size);
  if (cached?.fresh && inm && etagMatches(String(inm), cached.etag)) {
    return reply
      .status(304)
      .header("etag", cached.etag)
      .header("cache-control", "public, max-age=31536000, immutable")
      .send();
  }
  try {
    const { meta, data } = await svc.variant(row, w, fmt);
    if (inm && etagMatches(String(inm), meta.etag)) {
      return reply
        .status(304)
        .header("etag", meta.etag)
        .header("cache-control", "public, max-age=31536000, immutable")
        .send();
    }
    const body = data ?? (await svc.cache.read(meta));
    return base(meta.etag, body.length, meta.mtimeMs).send(body);
  } catch (e) {
    if (e instanceof VariantError) {
      if (e.code === "busy")
        return reply
          .status(503)
          .header("retry-after", "5")
          .header("cache-control", "no-store")
          .send({ error: { code: "unavailable", message: "Image pipeline busy" } });
      req.log.info({ imageId: row.id, reason: e.code, detail: e.message }, "image fallback");
      return err(reply, 404, "not_found", "Image unavailable", FALLBACK_CC);
    }
    throw e;
  }
}

const rl = { config: { rateLimit: { max: 1500, timeWindow: "1 minute" } } };
const Errors = z.unknown();

const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = () => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log ?? silentLog });
  const svc = () => getImageService(deps());
  const secret = () => imageSecretOf(app.config);

  // Primary route: /v1/img/:id/:w.:ext?sig=&exp=
  app.get(
    "/v1/img/:id/:file",
    {
      ...rl,
      schema: {
        tags: ["images"],
        summary: "Signed, resized, cached image variant",
        params: z.object({
          id: z
            .string()
            .min(8)
            .max(40)
            .regex(/^[0-9A-Za-z_-]+$/),
          file: z.string().max(16),
        }),
        querystring: z.object({
          sig: z.string().max(64).optional(),
          exp: z
            .string()
            .regex(/^\d{1,12}$/)
            .optional(),
        }),
        response: { 200: z.any(), 304: z.any(), 403: Errors, 404: Errors, 410: Errors, 503: Errors },
      },
    },
    async (req, reply) => {
      const { id, file } = req.params;
      const m = /^(\d{2,4})\.(webp|avif|jpe?g)$/i.exec(file);
      const w = m ? Number(m[1]) : 0;
      const fmt = m ? parseFormat(m[2] as string) : null;
      if (!m || !fmt || !isWidth(w)) return err(reply, 404, "not_found", "Unknown variant", FALLBACK_CC);
      const v = verifyVariant(
        secret(),
        id,
        w,
        fmt === "jpg" ? "jpg" : fmt,
        req.query.sig,
        req.query.exp,
        Math.floor(Date.now() / 1000),
      );
      if (!v.ok) return err(reply, 403, "forbidden", `Invalid image signature (${v.reason})`);
      const s = svc();
      const row = s.getImage(id);
      if (!row) return err(reply, 404, "not_found", "Image not found", FALLBACK_CC);
      return respond(req, reply, s, row, w, fmt);
    },
  );

  // Legacy/compat route used by feed cards: /v1/img?u=<upstream>&w=&e=&s=  (HMAC over u,w,e).
  app.get(
    "/v1/img",
    {
      ...rl,
      schema: {
        tags: ["images"],
        summary: "Signed image by upstream URL (resolved against stored images only)",
        querystring: z.object({
          u: z.string().max(2048),
          w: z
            .string()
            .regex(/^\d{1,4}$/)
            .optional(),
          e: z
            .string()
            .regex(/^\d{1,12}$/)
            .optional(),
          s: z.string().max(64),
        }),
        response: { 200: z.any(), 304: z.any(), 403: Errors, 404: Errors, 410: Errors, 503: Errors },
      },
    },
    async (req, reply) => {
      const v = verifyImageParams(req.query, secret());
      if (!v.ok) return err(reply, 403, "forbidden", `Invalid image signature (${v.reason})`);
      const s = svc();
      const row = s.resolveByUrl(v.url);
      if (!row) return err(reply, 404, "not_found", "Image not found", FALLBACK_CC);
      const accept = String(req.headers.accept ?? "");
      const fmt: ImageFormat = /image\/avif/.test(accept)
        ? "avif"
        : /image\/webp/.test(accept) || accept === ""
          ? "webp"
          : "jpg";
      reply.header("vary", "Accept");
      return respond(req, reply, s, row, snapWidth(v.width ?? 640), fmt);
    },
  );

  // Background: thumbhash + dominant colour + natural size for images that lack them.
  const scheduler = new Scheduler({
    onError: (name, e) => app.log.error({ err: e, job: name }, "scheduled job failed"),
  });
  scheduler.add({
    name: "images.meta",
    everyMs: 60_000,
    jitterMs: 5_000,
    timeoutMs: 55_000,
    runOnStart: false,
    run: async () => {
      const r = await svc().backfillMeta(10);
      if (r.processed) app.log.info(r, "image meta backfill");
    },
  });
  if (app.config.NODE_ENV !== "test") app.addHook("onReady", async () => scheduler.start());
  app.addHook("onClose", async () => scheduler.stop(2_000));
};

export default plugin;
