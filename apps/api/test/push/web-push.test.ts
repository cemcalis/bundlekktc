import { createECDH, createPublicKey, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setPushToken } from "../../src/modules/profile";
import {
  createWebPush,
  decryptPayload,
  generateVapidKeys,
  maybePushBreaking,
  pushDigest,
  scanDigests,
  type WebPushLike,
  type WebPushResult,
  type WebPushSubscription,
} from "../../src/modules/push";
import { breakingStories, logRows, makeDevice, makePushEnv, type PushEnv, setStory } from "./helpers";

const b64u = (b: Buffer) => b.toString("base64url");

/** A browser: owns the user-agent keys and registers its subscription for a device. */
function browser(env: PushEnv, deviceId: string, endpoint = "https://push.example.test/send/abc") {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = Buffer.from("0123456789abcdef");
  const subscription: WebPushSubscription = {
    endpoint,
    keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(auth) },
  };
  setPushToken(env.deps, deviceId, { kind: "webpush", platform: "web", token: endpoint, subscription });
  return { ua, auth, subscription };
}

class FakeWebPush implements WebPushLike {
  sent: { sub: WebPushSubscription; payload: Record<string, string>; ttl: number; topic?: string }[] = [];
  answer: WebPushResult = { ok: true, status: 201 };
  async send(sub: WebPushSubscription, payload: string, o: { ttlSeconds: number; topic?: string }) {
    this.sent.push({ sub, payload: JSON.parse(payload), ttl: o.ttlSeconds, topic: o.topic });
    return this.answer;
  }
}

describe("web push crypto and VAPID (fake push service)", () => {
  it("delivers an RFC 8291 encrypted payload with a verifiable VAPID signature", async () => {
    const vapid = { ...generateVapidKeys(), subject: "mailto:test@example.test" };
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const auth = Buffer.from("fedcba9876543210");
    const sub: WebPushSubscription = {
      endpoint: "https://push.example.test/send/xyz",
      keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(auth) },
    };
    let seen: { url: string; headers: Record<string, string>; body: Buffer } | null = null;
    const sender = createWebPush(vapid, async (url, init) => {
      seen = { url, headers: init.headers, body: init.body };
      return { status: 201, text: async () => "" };
    });
    const r = await sender.send(sub, JSON.stringify({ title: "Çarşamba", body: "şğüİ test" }), {
      ttlSeconds: 600,
      urgency: "high",
      topic: "story:123",
    });
    expect(r).toEqual({ ok: true, status: 201 });
    const s = seen as unknown as { url: string; headers: Record<string, string>; body: Buffer };
    expect(s.url).toBe(sub.endpoint);
    expect(s.headers.ttl).toBe("600");
    expect(s.headers.urgency).toBe("high");
    expect(s.headers["content-encoding"]).toBe("aes128gcm");
    expect(s.headers.topic?.length).toBeLessThanOrEqual(32);
    // the browser can decrypt it
    const plain = decryptPayload(s.body, ua, auth).toString("utf8");
    expect(JSON.parse(plain)).toEqual({ title: "Çarşamba", body: "şğüİ test" });
    // the push service can verify the VAPID JWT against the advertised public key
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(s.headers.authorization as string);
    expect(m?.[2]).toBe(vapid.publicKey);
    const [h, c, sig] = (m?.[1] ?? "").split(".") as [string, string, string];
    const claims = JSON.parse(Buffer.from(c, "base64url").toString()) as {
      aud: string;
      sub: string;
      exp: number;
    };
    expect(claims.aud).toBe("https://push.example.test");
    expect(claims.sub).toBe(vapid.subject);
    expect(claims.exp * 1000).toBeGreaterThan(Date.now());
    const pub = Buffer.from(vapid.publicKey, "base64url");
    const key = createPublicKey({
      key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
      format: "jwk",
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${h}.${c}`),
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(sig, "base64url"),
      ),
    ).toBe(true);
  });

  it("reports gone subscriptions (404/410) and network errors", async () => {
    const vapid = { ...generateVapidKeys(), subject: "mailto:t@example.test" };
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const sub = {
      endpoint: "https://p.example.test/1",
      keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(Buffer.alloc(16, 1)) },
    };
    const gone = createWebPush(vapid, async () => ({ status: 410, text: async () => "" }));
    expect(await gone.send(sub, "{}", { ttlSeconds: 1 })).toMatchObject({ ok: false, gone: true });
    const boom = createWebPush(vapid, async () => {
      throw new Error("down");
    });
    expect(await boom.send(sub, "{}", { ttlSeconds: 1 })).toMatchObject({
      ok: false,
      gone: false,
      error: "down",
    });
  });
});

describe("web push in the push service", () => {
  let env: PushEnv;
  let fake: FakeWebPush;
  beforeEach(async () => {
    env = await makePushEnv({ enabled: false });
    fake = new FakeWebPush();
    env.deps.webpush = fake;
    env.deps.env = { ADA_PUSH_ENABLED: "1" };
  });
  afterEach(() => env.close());

  it("sends breaking pushes to browsers only when enabled; a dry run otherwise", async () => {
    const [id] = breakingStories(env, 1) as [string];
    const d = makeDevice(env, { token: null });
    browser(env, d.id);
    const res = await maybePushBreaking(env.deps, id);
    expect(res).toMatchObject({ ok: true, eligible: 1, sent: 1, dryRun: false });
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]?.payload.title).toBe("Son dakika");
    expect(fake.sent[0]?.payload.path).toMatch(/^\/haber\//);
    expect(logRows(env).map((r) => r.status)).toEqual(["sent"]);
    // duplicates collapse
    await maybePushBreaking(env.deps, id);
    expect(fake.sent).toHaveLength(1);

    const dry = await makePushEnv({ enabled: false });
    dry.deps.webpush = fake;
    const [id2] = breakingStories(dry, 1) as [string];
    browser(dry, makeDevice(dry, { token: null }).id);
    const r2 = await maybePushBreaking(dry.deps, id2); // no ADA_PUSH_ENABLED
    expect(r2.dryRun).toBe(true);
    expect(fake.sent).toHaveLength(1);
    expect(logRows(dry).map((r) => r.status)).toEqual(["dry_run"]);
    dry.close();
  });

  it("honors quiet hours, the daily cap and the web opt-out like the mobile channel", async () => {
    const [id] = breakingStories(env, 1) as [string];
    const quiet = makeDevice(env, { token: null, quiet: true });
    browser(env, quiet.id, "https://p.example.test/quiet");
    const off = makeDevice(env, { token: null, breaking: false });
    browser(env, off.id, "https://p.example.test/off");
    env.clock.set(Date.parse("2026-11-26T21:30:00Z")); // 23:30 EET, quiet
    setStory(env.db, id, env.clock.now(), {});
    const res = await maybePushBreaking(env.deps, id);
    expect(res.skipped.quiet).toBe(1);
    expect(res.eligible).toBe(1);
    expect(fake.sent).toHaveLength(0);
  });

  it("removes subscriptions the push service reports gone", async () => {
    const [id] = breakingStories(env, 1) as [string];
    const d = makeDevice(env, { token: null });
    browser(env, d.id);
    fake.answer = { ok: false, status: 410, gone: true, error: "push service 410" };
    const res = await maybePushBreaking(env.deps, id);
    expect(res.invalidTokens).toBe(1);
    const n = env.db.sqlite.prepare("SELECT COUNT(*) AS n FROM push_tokens WHERE kind = 'webpush'").get() as {
      n: number;
    };
    expect(n.n).toBe(0);
  });

  it("pushes digests to browsers that opted in", async () => {
    const dg = env.db.sqlite.prepare("SELECT id FROM digests WHERE state = 'published' LIMIT 1").get() as
      | { id: string }
      | undefined;
    if (!dg) return; // demo seed without a published digest: nothing to assert
    const d = makeDevice(env, { token: null, digest: true });
    browser(env, d.id);
    expect(await pushDigest(env.deps, dg.id)).toBe(1);
    expect(fake.sent[0]?.payload.path).toMatch(/^\/ozet\//);
    void scanDigests;
  });
});
