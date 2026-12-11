import type { Config } from "../../config";
import { signImageUrl, verifyImageParams } from "../../lib/image-sign";

/** Same dev fallback as the feed module so URLs keep verifying when no secret is configured. */
export const DEV_IMAGE_SECRET = "ada-dev-image-secret-not-for-production";
export const imageSecretOf = (c: Pick<Config, "ADA_IMAGE_SECRET">): string =>
  c.ADA_IMAGE_SECRET ?? DEV_IMAGE_SECRET;

const subject = (imageId: string, ext: string) => `img:${imageId}:${ext}`;

/**
 * HMAC over (image id, extension, width, expiry) using lib/image-sign. The URL carries no upstream
 * URL at all: the proxy resolves the id in our own table, so it can never be an open relay.
 */
export function signVariant(
  secret: string,
  imageId: string,
  width: number,
  ext: string,
  expiresAt?: number,
): { sig: string; exp?: number } {
  const url = signImageUrl(subject(imageId, ext), { secret, width, ...(expiresAt ? { expiresAt } : {}) });
  const q = new URLSearchParams(url.slice(url.indexOf("?") + 1));
  return { sig: q.get("s") as string, ...(expiresAt ? { exp: expiresAt } : {}) };
}

export function verifyVariant(
  secret: string,
  imageId: string,
  width: number,
  ext: string,
  sig: string | undefined,
  exp: string | undefined,
  nowSec: number,
): { ok: true } | { ok: false; reason: "missing" | "bad_signature" | "expired" } {
  const r = verifyImageParams(
    { u: subject(imageId, ext), w: String(width), ...(exp ? { e: exp } : {}), ...(sig ? { s: sig } : {}) },
    secret,
    nowSec,
  );
  return r.ok ? { ok: true } : { ok: false, reason: r.reason };
}

export function variantUrl(
  base: string,
  secret: string,
  imageId: string,
  width: number,
  ext: string,
  expiresAt?: number,
): string {
  const { sig, exp } = signVariant(secret, imageId, width, ext, expiresAt);
  const q = new URLSearchParams({ sig });
  if (exp) q.set("exp", String(exp));
  return `${base.replace(/\/$/, "")}/${imageId}/${width}.${ext}?${q.toString()}`;
}
