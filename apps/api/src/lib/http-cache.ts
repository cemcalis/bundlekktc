import { createHash } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";

export function etagOf(body: string | Buffer, weak = true): string {
  const h = createHash("sha1").update(body).digest("base64url").slice(0, 27);
  return `${weak ? "W/" : ""}"${h}"`;
}
const strip = (t: string) => t.trim().replace(/^W\//, "");
/** If-None-Match evaluation (weak comparison). */
export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === "*") return true;
  return ifNoneMatch.split(",").some((t) => strip(t) === strip(etag));
}
export interface CacheControlOpts {
  maxAge?: number;
  sMaxAge?: number;
  staleWhileRevalidate?: number;
  staleIfError?: number;
  scope?: "public" | "private";
  noStore?: boolean;
  immutable?: boolean;
}
export function cacheControl(o: CacheControlOpts): string {
  if (o.noStore) return "no-store";
  const p: string[] = [o.scope ?? "public"];
  if (o.maxAge !== undefined) p.push(`max-age=${o.maxAge}`);
  if (o.sMaxAge !== undefined) p.push(`s-maxage=${o.sMaxAge}`);
  if (o.staleWhileRevalidate) p.push(`stale-while-revalidate=${o.staleWhileRevalidate}`);
  if (o.staleIfError) p.push(`stale-if-error=${o.staleIfError}`);
  if (o.immutable) p.push("immutable");
  return p.join(", ");
}
/**
 * Send a cacheable payload: sets ETag/Cache-Control/Last-Modified and answers 304 on
 * a matching If-None-Match / If-Modified-Since.
 */
export function sendCacheable(
  req: FastifyRequest,
  reply: FastifyReply,
  payload: unknown,
  opts: CacheControlOpts & { lastModified?: Date | number; contentType?: string } = {},
): FastifyReply {
  const isStr = typeof payload === "string" || Buffer.isBuffer(payload);
  const text = isStr ? (payload as string | Buffer) : JSON.stringify(payload);
  const etag = etagOf(text);
  void reply
    .header("etag", etag)
    .header("cache-control", cacheControl(opts))
    .header("vary", "Accept-Encoding");
  let lm: Date | undefined;
  if (opts.lastModified !== undefined) {
    lm = new Date(opts.lastModified);
    void reply.header("last-modified", lm.toUTCString());
  }
  const inm = req.headers["if-none-match"];
  const ims = req.headers["if-modified-since"];
  let notModified = false;
  if (inm) notModified = etagMatches(String(inm), etag);
  else if (ims && lm) {
    const t = Date.parse(String(ims));
    notModified = !Number.isNaN(t) && Math.floor(lm.getTime() / 1000) * 1000 <= t;
  }
  if (notModified) return reply.status(304).send();
  const ct = opts.contentType ?? (isStr ? undefined : "application/json; charset=utf-8");
  if (ct) void reply.header("content-type", ct);
  return reply.send(text);
}
