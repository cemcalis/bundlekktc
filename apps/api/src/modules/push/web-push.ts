import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";

/**
 * Dependency-free Web Push sender: VAPID (RFC 8292, ES256 JWT) + message encryption (RFC 8291, aes128gcm).
 * Keys come from env ADA_VAPID_PUBLIC_KEY / ADA_VAPID_PRIVATE_KEY / ADA_VAPID_SUBJECT (VAPID_* also accepted).
 * Sending is a dry run unless ADA_PUSH_ENABLED is set AND both keys exist (see `webPushEnabled` in service.ts).
 */

export interface WebPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface WebPushOptions {
  ttlSeconds: number;
  urgency?: "very-low" | "low" | "normal" | "high";
  /** Replaces an earlier pending message with the same topic (<= 32 url-safe chars). */
  topic?: string;
}

export type WebPushResult =
  | { ok: true; status: number }
  | { ok: false; status: number; gone: boolean; error: string };

/** The slice of the sender the push service uses (tests inject a fake). */
export interface WebPushLike {
  send(sub: WebPushSubscription, payload: string, opts: WebPushOptions): Promise<WebPushResult>;
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: Buffer },
) => Promise<{
  status: number;
  text(): Promise<string>;
}>;

const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
const unb64u = (s: string) => Buffer.from(s, "base64url");

export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const e = createECDH("prime256v1");
  e.generateKeys();
  return { publicKey: b64u(e.getPublicKey()), privateKey: b64u(e.getPrivateKey()) };
}

export function vapidFromEnv(env: Record<string, string | undefined>): VapidConfig | null {
  const publicKey = env.ADA_VAPID_PUBLIC_KEY ?? env.VAPID_PUBLIC_KEY;
  const privateKey = env.ADA_VAPID_PRIVATE_KEY ?? env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  const subject = env.ADA_VAPID_SUBJECT ?? env.VAPID_SUBJECT ?? "mailto:push@adahaber.example";
  return { publicKey, privateKey, subject };
}

function signJwt(v: VapidConfig, audience: string, nowSec: number): string {
  const pub = unb64u(v.publicKey);
  const key = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      d: v.privateKey,
      x: b64u(pub.subarray(1, 33)),
      y: b64u(pub.subarray(33, 65)),
    },
    format: "jwk",
  });
  const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(Buffer.from(JSON.stringify({ aud: audience, exp: nowSec + 12 * 3600, sub: v.subject })));
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64u(sig)}`;
}

export function vapidAuthHeader(
  v: VapidConfig,
  endpoint: string,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  return `vapid t=${signJwt(v, new URL(endpoint).origin, nowSec)}, k=${v.publicKey}`;
}

/** RFC 8291 aes128gcm body (single record). */
export function encryptPayload(
  sub: WebPushSubscription,
  payload: Buffer,
  rnd: { salt?: Buffer; ecdh?: ReturnType<typeof createECDH> } = {},
): Buffer {
  const uaPublic = unb64u(sub.keys.p256dh);
  const authSecret = unb64u(sub.keys.auth);
  const as = rnd.ecdh ?? createECDH("prime256v1");
  if (!rnd.ecdh) as.generateKeys();
  const asPublic = as.getPublicKey();
  const salt = rnd.salt ?? randomBytes(16);
  const shared = as.computeSecret(uaPublic);
  const ikm = Buffer.from(
    hkdfSync(
      "sha256",
      shared,
      authSecret,
      Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]),
      32,
    ),
  );
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  if (payload.length > 3993) throw new Error("web push payload too large");
  const c = createCipheriv("aes-128-gcm", cek, nonce);
  const enc = Buffer.concat([
    c.update(Buffer.concat([payload, Buffer.from([2])])),
    c.final(),
    c.getAuthTag(),
  ]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, enc]);
}

/** Inverse of encryptPayload for the user agent side; used by tests and the fake push service. */
export function decryptPayload(
  body: Buffer,
  uaEcdh: ReturnType<typeof createECDH>,
  authSecret: Buffer,
): Buffer {
  const salt = body.subarray(0, 16);
  const idlen = body[20] as number;
  const asPublic = body.subarray(21, 21 + idlen);
  const data = body.subarray(21 + idlen);
  const uaPublic = uaEcdh.getPublicKey();
  const shared = uaEcdh.computeSecret(asPublic);
  const ikm = Buffer.from(
    hkdfSync(
      "sha256",
      shared,
      authSecret,
      Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]),
      32,
    ),
  );
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(data.subarray(data.length - 16));
  const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
  let end = plain.length - 1;
  while (end > 0 && plain[end] === 0) end--;
  return plain.subarray(0, end);
}

export function createWebPush(
  vapid: VapidConfig,
  fetchImpl: FetchLike = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }),
): WebPushLike {
  return {
    async send(sub, payload, opts) {
      try {
        const body = encryptPayload(sub, Buffer.from(payload, "utf8"));
        const headers: Record<string, string> = {
          authorization: vapidAuthHeader(vapid, sub.endpoint),
          "content-encoding": "aes128gcm",
          "content-type": "application/octet-stream",
          ttl: String(Math.max(0, Math.floor(opts.ttlSeconds))),
          urgency: opts.urgency ?? "normal",
        };
        if (opts.topic) headers.topic = b64u(Buffer.from(opts.topic)).slice(0, 32);
        const res = await fetchImpl(sub.endpoint, { method: "POST", headers, body });
        if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
        const gone = res.status === 404 || res.status === 410;
        return { ok: false, status: res.status, gone, error: `push service ${res.status}` };
      } catch (e) {
        return {
          ok: false,
          status: 0,
          gone: false,
          error: e instanceof Error ? e.message.slice(0, 200) : "send failed",
        };
      }
    },
  };
}
