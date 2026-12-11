import { createHash, createPublicKey, type JsonWebKey, verify } from "node:crypto";

export type OAuthProvider = "apple" | "google";
export interface OAuthIdentity {
  provider: OAuthProvider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
}
export type JwksFetcher = (url: string) => Promise<{ keys: (JsonWebKey & { kid?: string })[] }>;

const JWKS: Record<OAuthProvider, string> = {
  google: "https://www.googleapis.com/oauth2/v3/certs",
  apple: "https://appleid.apple.com/auth/keys",
};
const ISSUERS: Record<OAuthProvider, string[]> = {
  google: ["https://accounts.google.com", "accounts.google.com"],
  apple: ["https://appleid.apple.com"],
};

export const fetchJwks: JwksFetcher = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  return (await res.json()) as { keys: (JsonWebKey & { kid?: string })[] };
};

const cache = new Map<string, { at: number; keys: (JsonWebKey & { kid?: string })[] }>();
const CACHE_MS = 6 * 3_600_000;

const b64u = (s: string) => Buffer.from(s, "base64url");
const parseJson = (s: string): Record<string, unknown> => JSON.parse(b64u(s).toString("utf8"));

export class OAuthError extends Error {}

/**
 * Verifies an OpenID Connect ID token (RS256) against the provider's JWKS: signature, issuer, audience (one of the
 * owner's client ids), expiry, and and the nonce (required for both providers). Throws OAuthError on any failure; the message is
 * for tests only (routes answer a generic 401).
 */
export async function verifyIdToken(opts: {
  provider: OAuthProvider;
  idToken: string;
  clientIds: string[];
  /** Required: the raw nonce the client put in the sign-in request (the token carries it, or its sha256 hex). */
  nonce: string;
  now: number;
  fetchJwks?: JwksFetcher;
}): Promise<OAuthIdentity> {
  const { provider, idToken, clientIds } = opts;
  if (!clientIds.length) throw new OAuthError("provider disabled");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new OAuthError("malformed");
  const [h, p, sig] = parts as [string, string, string];
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = parseJson(h);
    claims = parseJson(p);
  } catch {
    throw new OAuthError("malformed");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new OAuthError("alg");
  const url = JWKS[provider];
  const load = opts.fetchJwks ?? fetchJwks;
  let hit = cache.get(url);
  // an unknown kid refetches at most once a minute, so random kids cannot make us hammer the provider
  if (
    !hit ||
    opts.now - hit.at > CACHE_MS ||
    (!hit.keys.some((k) => k.kid === header.kid) && opts.now - hit.at > 60_000)
  ) {
    hit = { at: opts.now, keys: (await load(url)).keys };
    cache.set(url, hit);
  }
  const jwk = hit.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new OAuthError("unknown key");
  const ok = verify(
    "RSA-SHA256",
    Buffer.from(`${h}.${p}`),
    createPublicKey({ key: jwk, format: "jwk" }),
    b64u(sig),
  );
  if (!ok) throw new OAuthError("signature");
  if (!ISSUERS[provider].includes(String(claims.iss))) throw new OAuthError("issuer");
  const aud = Array.isArray(claims.aud) ? claims.aud.map(String) : [String(claims.aud)];
  if (!aud.some((a) => clientIds.includes(a))) throw new OAuthError("audience");
  const exp = Number(claims.exp);
  if (!Number.isFinite(exp) || exp * 1000 < opts.now - 60_000) throw new OAuthError("expired");
  if (typeof claims.sub !== "string" || !claims.sub) throw new OAuthError("subject");
  const hashed = createHash("sha256").update(opts.nonce).digest("hex");
  if (typeof claims.nonce !== "string" || (claims.nonce !== opts.nonce && claims.nonce !== hashed))
    throw new OAuthError("nonce");
  const verified = claims.email_verified === true || claims.email_verified === "true";
  return {
    provider,
    subject: claims.sub,
    email: typeof claims.email === "string" ? claims.email.toLowerCase() : null,
    emailVerified: verified,
  };
}

/** Test hook. */
export const clearJwksCache = () => cache.clear();
