import { createHmac, timingSafeEqual } from "node:crypto";

export interface ImageSignOptions {
  secret: string;
  /** e.g. "/v1/img" or "https://api.example/v1/img" */
  basePath?: string;
  /** seconds since epoch; omit for non-expiring */
  expiresAt?: number;
  width?: number;
}
function sig(secret: string, url: string, w: number | undefined, exp: number | undefined): string {
  return createHmac("sha256", secret)
    .update(`${url}\n${w ?? ""}\n${exp ?? ""}`)
    .digest("base64url")
    .slice(0, 32);
}
export function signImageUrl(srcUrl: string, o: ImageSignOptions): string {
  const q = new URLSearchParams({ u: srcUrl });
  if (o.width) q.set("w", String(o.width));
  if (o.expiresAt) q.set("e", String(o.expiresAt));
  q.set("s", sig(o.secret, srcUrl, o.width, o.expiresAt));
  return `${o.basePath ?? "/v1/img"}?${q.toString()}`;
}
export type VerifyResult =
  | { ok: true; url: string; width?: number }
  | { ok: false; reason: "missing" | "bad_signature" | "expired" };
export function verifyImageParams(
  params: { u?: string; w?: string; e?: string; s?: string },
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): VerifyResult {
  if (!params.u || !params.s) return { ok: false, reason: "missing" };
  const w = params.w ? Number(params.w) : undefined;
  const e = params.e ? Number(params.e) : undefined;
  if ((params.w && !Number.isFinite(w)) || (params.e && !Number.isFinite(e)))
    return { ok: false, reason: "bad_signature" };
  const a = Buffer.from(sig(secret, params.u, w, e));
  const b = Buffer.from(params.s);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "bad_signature" };
  if (e !== undefined && nowSec > e) return { ok: false, reason: "expired" };
  return { ok: true, url: params.u, ...(w !== undefined ? { width: w } : {}) };
}
