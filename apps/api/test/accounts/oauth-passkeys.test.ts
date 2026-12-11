import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeCbor } from "../../src/modules/accounts/cbor";
import { clearJwksCache } from "../../src/modules/accounts/oauth";
import { setSetting } from "../../src/modules/admin/settings";
import { type AccountsEnv, makeAccountsEnv, newDevice } from "./env";

let env: AccountsEnv;
beforeAll(async () => {
  env = await makeAccountsEnv({ ADA_GOOGLE_CLIENT_IDS: "google-client.apps.example" });
});
afterAll(() => env.close());

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

// ---- Apple / Google: a test RSA key stands in for the provider's JWKS --------------------------------------------
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...rsa.publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const idToken = (claims: Record<string, unknown>, key = rsa.privateKey, kid = "k1") => {
  const h = b64u(JSON.stringify({ alg: "RS256", kid }));
  const p = b64u(JSON.stringify(claims));
  return `${h}.${p}.${b64u(sign("RSA-SHA256", Buffer.from(`${h}.${p}`), key))}`;
};
const exp = () => Math.floor(env.clock.now() / 1000) + 600;
const google = (over: Record<string, unknown> = {}) => ({
  iss: "https://accounts.google.com",
  aud: "google-client.apps.example",
  sub: "g-123",
  email: "Person@Gmail.com",
  email_verified: true,
  nonce: "client-nonce-1",
  exp: exp(),
  ...over,
});
const N = "client-nonce-1";

describe("Google / Apple ID tokens", () => {
  it("is disabled for Apple until a client id is set (nothing ships by default)", async () => {
    const d = await newDevice(env.app);
    clearJwksCache();
    env.app.accounts.fetchJwks = async () => ({ keys: [jwk] });
    const r = await env.post("/v1/accounts/apple", d.h, {
      idToken: idToken({ ...google(), iss: "https://appleid.apple.com", aud: "x.apple" }),
      nonce: N,
    });
    expect(r.statusCode).toBe(503);
    expect((await env.get("/v1/accounts/providers")).json()).toMatchObject({
      apple: false,
      google: true,
      googleClientId: "google-client.apps.example",
    });
  });

  it("signs in with a valid Google token and links the same email account", async () => {
    const d = await newDevice(env.app);
    const r = await env.post("/v1/accounts/google", d.h, { idToken: idToken(google()), nonce: N });
    expect(r.statusCode).toBe(200);
    expect(r.json().created).toBe(true);
    expect(r.json().account.providers).toContain("google");
    // the same person by email code later lands in the same account
    const d2 = await newDevice(env.app);
    const mail = await env.signIn("person@gmail.com", d2);
    expect(mail.body.account.id).toBe(r.json().account.id);
    // and the Google identity signs in again to it
    const d3 = await newDevice(env.app);
    const again = await env.post("/v1/accounts/google", d3.h, {
      idToken: idToken(google({ exp: exp() + 1 })),
      nonce: N,
    });
    expect(again.json().created).toBe(false);
    expect(again.json().account.id).toBe(r.json().account.id);
  });

  it("rejects wrong signature, audience, issuer, expiry, algorithm", async () => {
    const d = await newDevice(env.app);
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const bad = [
      idToken(google(), other.privateKey),
      idToken(google({ aud: "someone-else" })),
      idToken(google({ iss: "https://evil.example" })),
      idToken(google({ exp: Math.floor(env.clock.now() / 1000) - 3600 })),
      idToken(google(), rsa.privateKey, "unknown-kid"),
      `${b64u(JSON.stringify({ alg: "none", kid: "k1" }))}.${b64u(JSON.stringify(google()))}.x`,
      "not.a.jwt.at.all",
    ];
    for (const t of bad) {
      const r = await env.post("/v1/accounts/google", d.h, {
        idToken: t.length >= 20 ? t : `${t}${"x".repeat(20)}`,
        nonce: N,
      });
      expect(r.statusCode, t.slice(0, 30)).toBe(401);
    }
  });

  it("needs the nonce, and an ID token signs in only once", async () => {
    const d = await newDevice(env.app);
    const t = idToken(google({ sub: "g-nonce", exp: exp() + 2 }));
    expect((await env.post("/v1/accounts/google", d.h, { idToken: t })).statusCode).toBe(422);
    expect(
      (await env.post("/v1/accounts/google", d.h, { idToken: t, nonce: "other-nonce-9" })).statusCode,
    ).toBe(401);
    const noClaim = idToken(google({ sub: "g-nonce2", nonce: undefined }));
    expect((await env.post("/v1/accounts/google", d.h, { idToken: noClaim, nonce: N })).statusCode).toBe(401);
    expect((await env.post("/v1/accounts/google", d.h, { idToken: t, nonce: N })).statusCode).toBe(200);
    const d2 = await newDevice(env.app);
    expect((await env.post("/v1/accounts/google", d2.h, { idToken: t, nonce: N })).statusCode).toBe(401);
  });

  it("Apple works once the owner sets a client id (admin setting), and honours the nonce", async () => {
    const d = await newDevice(env.app);
    setSetting(env.deps, "accounts.apple.clientids", ["com.example.ada"]);
    const apple = (over: Record<string, unknown> = {}) => ({
      iss: "https://appleid.apple.com",
      aud: "com.example.ada",
      sub: "a-777",
      email: "relay@privaterelay.appleid.com",
      email_verified: "true",
      nonce: createHash("sha256").update("raw-nonce-123").digest("hex"),
      exp: exp(),
      ...over,
    });
    expect(
      (await env.post("/v1/accounts/apple", d.h, { idToken: idToken(apple()), nonce: "wrong-nonce-xyz" }))
        .statusCode,
    ).toBe(401);
    const ok = await env.post("/v1/accounts/apple", d.h, {
      idToken: idToken(apple()),
      nonce: "raw-nonce-123",
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().account.providers).toContain("apple");
    expect((await env.get("/v1/accounts/providers")).json().apple).toBe(true);
  });
});

// ---- Passkeys: a tiny software authenticator (ES256, attestation "none") ------------------------------------------
const cbor = (v: unknown): Buffer => {
  const head = (major: number, n: number) =>
    n < 24
      ? Buffer.from([(major << 5) | n])
      : n < 256
        ? Buffer.from([(major << 5) | 24, n])
        : Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  const m = v as Map<unknown, unknown>;
  return Buffer.concat([head(5, m.size), ...[...m].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
};
function authenticator(origin = "http://localhost:3000", rpId = "localhost") {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const j = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const credId = Buffer.from(crypto.getRandomValues(new Uint8Array(32)));
  let counter = 0;
  const rpHash = createHash("sha256").update(rpId).digest();
  const clientData = (type: string, challenge: string, o = origin) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: o }));
  return {
    id: b64u(credId),
    create(challenge: string, o = origin) {
      const cose = cbor(
        new Map<unknown, unknown>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, Buffer.from(j.x, "base64url")],
          [-3, Buffer.from(j.y, "base64url")],
        ]),
      );
      const idLen = Buffer.alloc(2);
      idLen.writeUInt16BE(credId.length);
      const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x45]),
        Buffer.alloc(4),
        Buffer.alloc(16),
        idLen,
        credId,
        cose,
      ]);
      const att = cbor(
        new Map<unknown, unknown>([
          ["fmt", "none"],
          ["attStmt", new Map()],
          ["authData", authData],
        ]),
      );
      return {
        id: b64u(credId),
        rawId: b64u(credId),
        type: "public-key",
        response: {
          clientDataJSON: b64u(clientData("webauthn.create", challenge, o)),
          attestationObject: b64u(att),
        },
      };
    },
    get(challenge: string, bump = 1) {
      counter += bump;
      const c = Buffer.alloc(4);
      c.writeUInt32BE(counter);
      const authData = Buffer.concat([rpHash, Buffer.from([0x05]), c]);
      const cd = clientData("webauthn.get", challenge);
      const sig = sign(
        "sha256",
        Buffer.concat([authData, createHash("sha256").update(cd).digest()]),
        privateKey,
      );
      return {
        id: b64u(credId),
        rawId: b64u(credId),
        type: "public-key",
        response: { clientDataJSON: b64u(cd), authenticatorData: b64u(authData), signature: b64u(sig) },
      };
    },
  };
}

describe("cbor", () => {
  it("round-trips the shapes WebAuthn uses", () => {
    const m = decodeCbor(
      cbor(
        new Map<unknown, unknown>([
          ["a", 1],
          [-2, Buffer.from("xy")],
          [3, -7],
        ]),
      ),
    ) as Map<unknown, unknown>;
    expect(m.get("a")).toBe(1);
    expect(m.get(3)).toBe(-7);
    expect((m.get(-2) as Buffer).toString()).toBe("xy");
  });
});

describe("passkeys", () => {
  it("creates an account with a passkey, signs in again, and adds a second one", async () => {
    const dev = await newDevice(env.app);
    const auth = authenticator();
    const opts = (await env.post("/v1/accounts/passkeys/register/options", dev.h)).json();
    expect(opts.options.rp.id).toBe("localhost");
    expect(opts.options.authenticatorSelection.residentKey).toBe("required");
    const created = await env.post("/v1/accounts/passkeys/register/verify", dev.h, {
      challengeId: opts.challengeId,
      credential: auth.create(opts.options.challenge),
      label: "Test key",
    });
    expect(created.statusCode, created.body).toBe(200);
    expect(created.json().created).toBe(true);
    expect(created.json().account.providers).toEqual(["passkey"]);
    // the challenge is single use
    expect(
      (
        await env.post("/v1/accounts/passkeys/register/verify", dev.h, {
          challengeId: opts.challengeId,
          credential: auth.create(opts.options.challenge),
        })
      ).statusCode,
    ).toBe(401);

    const other = await newDevice(env.app);
    const lo = (await env.post("/v1/accounts/passkeys/login/options", undefined)).json();
    const login = await env.post("/v1/accounts/passkeys/login/verify", other.h, {
      challengeId: lo.challengeId,
      credential: auth.get(lo.options.challenge),
    });
    expect(login.statusCode, login.body).toBe(200);
    expect(login.json().account.id).toBe(created.json().account.id);

    // cloned authenticator: a counter that does not increase is refused
    const lo2 = (await env.post("/v1/accounts/passkeys/login/options", undefined)).json();
    const replay = await env.post("/v1/accounts/passkeys/login/verify", other.h, {
      challengeId: lo2.challengeId,
      credential: auth.get(lo2.options.challenge, -1),
    });
    expect(replay.statusCode).toBe(401);

    // add a second passkey while signed in
    const sh = { authorization: `Bearer ${created.json().session.token}` };
    const second = authenticator();
    const o2 = (await env.post("/v1/accounts/passkeys/register/options", sh)).json();
    expect(o2.options.excludeCredentials).toHaveLength(1);
    const add = await env.post("/v1/accounts/passkeys/register/verify", sh, {
      challengeId: o2.challengeId,
      credential: second.create(o2.options.challenge),
    });
    expect(add.statusCode, add.body).toBe(200);
    expect((await env.get("/v1/accounts/me", sh)).json().passkeys).toBe(2);
  });

  it("rejects a wrong origin, a wrong challenge and an unknown credential", async () => {
    const dev = await newDevice(env.app);
    const a = authenticator();
    const o = (await env.post("/v1/accounts/passkeys/register/options", dev.h)).json();
    expect(
      (
        await env.post("/v1/accounts/passkeys/register/verify", dev.h, {
          challengeId: o.challengeId,
          credential: a.create(o.options.challenge, "https://evil.example"),
        })
      ).statusCode,
    ).toBe(401);
    const o2 = (await env.post("/v1/accounts/passkeys/register/options", dev.h)).json();
    expect(
      (
        await env.post("/v1/accounts/passkeys/register/verify", dev.h, {
          challengeId: o2.challengeId,
          credential: a.create("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"),
        })
      ).statusCode,
    ).toBe(401);
    const lo = (await env.post("/v1/accounts/passkeys/login/options", undefined)).json();
    expect(
      (
        await env.post("/v1/accounts/passkeys/login/verify", dev.h, {
          challengeId: lo.challengeId,
          credential: authenticator().get(lo.options.challenge),
        })
      ).statusCode,
    ).toBe(401);
  });
});
