import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  type Account,
  type AccountExport,
  type AccountProvider,
  type AccountProviders,
  LIMITS,
  PrefsSchema,
  type SignInResult,
} from "@ada/shared";
import type Database from "better-sqlite3";
import { newId, nowIso, sha256Hex } from "../../db/util";
import { errors } from "../../lib/errors";
import { getSetting } from "../admin/settings";
import type { Deps } from "../content/types";
import { exportDevice } from "../profile/service";
import type { MailTransport } from "./mail";
import { type JwksFetcher, OAuthError, type OAuthProvider, verifyIdToken } from "./oauth";
import {
  newChallenge,
  PasskeyError,
  type RelyingParty,
  verifyAssertion,
  verifyRegistration,
} from "./passkeys";

export type { Deps };

const MIN = 60_000;
const DAY = 86_400_000;
export const CODE_TTL_MS = 10 * MIN;
export const CODE_MAX_ATTEMPTS = 5;
export const CODE_RESEND_MS = 30_000;
export const CODES_PER_HOUR = 3;
export const SESSION_TTL_MS = 90 * DAY;
const ROTATE_GRACE_MS = 2 * MIN;
const CHALLENGE_TTL_MS = 5 * MIN;
export const HOME_MARK = "account-home";
const nowOf = (d: Deps) => d.clock.now();
const db = (d: Deps): Database.Database => d.db.sqlite;

/** Test / injection seam: mail transport and the JWKS fetcher live on one mutable holder per app. */
export interface AccountRuntime {
  mail: MailTransport | null;
  fetchJwks?: JwksFetcher;
}

// ---------------------------------------------------------------------------------------------------------
// secrets and hashes (never log any of these)
// ---------------------------------------------------------------------------------------------------------

function pepperOf(deps: Deps): string {
  if (deps.config.ADA_AUTH_PEPPER) return deps.config.ADA_AUTH_PEPPER;
  const row = db(deps).prepare("SELECT value FROM account_meta WHERE key = 'pepper'").get() as
    | { value: string }
    | undefined;
  if (row) return row.value;
  const v = randomBytes(32).toString("hex");
  db(deps).prepare("INSERT OR IGNORE INTO account_meta (key, value) VALUES ('pepper', ?)").run(v);
  return (db(deps).prepare("SELECT value FROM account_meta WHERE key = 'pepper'").get() as { value: string })
    .value;
}
/**
 * Boot guard: a pepper given by env must equal the one the stored hashes were made with, otherwise every returning
 * email user would silently get a new empty account. With no accounts yet the stored pepper is simply replaced.
 */
export function assertPepper(deps: Deps): void {
  const env = deps.config.ADA_AUTH_PEPPER;
  const row = db(deps).prepare("SELECT value FROM account_meta WHERE key = 'pepper'").get() as
    | { value: string }
    | undefined;
  if (!env || !row || row.value === env) return;
  const n = (db(deps).prepare("SELECT COUNT(*) AS n FROM accounts").get() as { n: number }).n;
  if (n > 0)
    throw new Error(
      "ADA_AUTH_PEPPER differs from the pepper stored with existing accounts: unset it, or set it to the stored value (account_meta.pepper)",
    );
  db(deps).prepare("DELETE FROM account_meta WHERE key = 'pepper'").run();
}
const mac = (deps: Deps, purpose: string, s: string) =>
  createHmac("sha256", pepperOf(deps)).update(`${purpose}:${s}`).digest("hex");
const emailHash = (deps: Deps, email: string) => mac(deps, "email", email.trim().toLowerCase());
const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function emailHint(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

// ---------------------------------------------------------------------------------------------------------
// providers (what the clients may show)
// ---------------------------------------------------------------------------------------------------------

export function clientIds(deps: Deps, p: OAuthProvider): string[] {
  const env = p === "apple" ? deps.config.ADA_APPLE_CLIENT_IDS : deps.config.ADA_GOOGLE_CLIENT_IDS;
  const stored = getSetting<unknown>(deps, `accounts.${p}.clientids`, null);
  const list = Array.isArray(stored)
    ? stored.map(String)
    : typeof stored === "string"
      ? stored.split(",")
      : [];
  return [...(env?.split(",") ?? []), ...list].map((s) => s.trim()).filter(Boolean);
}

export function relyingParty(deps: Deps): RelyingParty {
  const pub = new URL(deps.config.ADA_PUBLIC_URL);
  return {
    id: deps.config.ADA_WEBAUTHN_RP_ID ?? pub.hostname,
    name: "Ada",
    origins: [
      pub.origin,
      ...(deps.config.ADA_WEBAUTHN_ORIGINS?.split(",").map((s) => s.trim()) ?? []),
    ].filter(Boolean),
  };
}

export function providers(deps: Deps, rt: AccountRuntime): AccountProviders {
  const apple = clientIds(deps, "apple");
  const google = clientIds(deps, "google");
  return {
    email: !!rt.mail,
    devMail: rt.mail?.kind === "dev",
    passkey: true,
    apple: apple.length > 0,
    google: google.length > 0,
    appleClientId: apple[0] ?? null,
    googleClientId: google[0] ?? null,
  };
}

// ---------------------------------------------------------------------------------------------------------
// accounts
// ---------------------------------------------------------------------------------------------------------

interface AccountRow {
  id: string;
  email_hash: string | null;
  email_hint: string | null;
  home_device_id: string | null;
  locale: string;
  created_at: string;
  last_seen_at: string;
}
export interface DeviceRef {
  id: string;
  platform: "ios" | "android" | "web";
}

function toAccount(deps: Deps, a: AccountRow): Account {
  const ids = db(deps).prepare("SELECT provider FROM account_identities WHERE account_id = ?").all(a.id) as {
    provider: string;
  }[];
  const passkeys = (
    db(deps).prepare("SELECT COUNT(*) AS n FROM account_passkeys WHERE account_id = ?").get(a.id) as {
      n: number;
    }
  ).n;
  const providers = new Set<AccountProvider>(ids.map((i) => i.provider as AccountProvider));
  if (a.email_hash) providers.add("email");
  if (passkeys) providers.add("passkey");
  return {
    id: a.id,
    emailHint: a.email_hint,
    providers: [...providers],
    passkeys,
    createdAt: a.created_at,
  };
}
export const getAccountRow = (deps: Deps, id: string) =>
  db(deps).prepare("SELECT * FROM accounts WHERE id = ?").get(id) as AccountRow | undefined;

function createAccount(
  deps: Deps,
  o: { email?: string | undefined; locale?: string | undefined; id?: string },
): AccountRow {
  const at = nowIso(nowOf(deps));
  const id = o.id ?? newId(nowOf(deps));
  const home = newId(nowOf(deps));
  const prefs = PrefsSchema.parse({ locale: o.locale ?? "tr" });
  db(deps).transaction(() => {
    // hidden home device: holds the account's saves / follows / mutes / history; its token is unknowable
    db(deps)
      .prepare(
        `INSERT INTO devices (id, token_hash, platform, locale, app_version, prefs, created_at, last_seen_at)
         VALUES (?, ?, 'web', ?, ?, ?, ?, ?)`,
      )
      .run(
        home,
        sha256Hex(randomBytes(32).toString("hex")),
        prefs.locale,
        HOME_MARK,
        JSON.stringify(prefs),
        at,
        at,
      );
    db(deps)
      .prepare(
        `INSERT INTO accounts (id, email_hash, email_hint, home_device_id, locale, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        o.email ? emailHash(deps, o.email) : null,
        o.email ? emailHint(o.email) : null,
        home,
        prefs.locale,
        at,
        at,
      );
  })();
  return getAccountRow(deps, id) as AccountRow;
}

function findOrCreateByEmail(
  deps: Deps,
  email: string,
  locale?: string,
): { account: AccountRow; created: boolean } {
  const hit = db(deps).prepare("SELECT * FROM accounts WHERE email_hash = ?").get(emailHash(deps, email)) as
    | AccountRow
    | undefined;
  return hit
    ? { account: hit, created: false }
    : { account: createAccount(deps, { email, locale }), created: true };
}

// ---------------------------------------------------------------------------------------------------------
// device linking + merge (the anonymous device's content moves into the account's home)
// ---------------------------------------------------------------------------------------------------------

const MOVE: { table: string; cols: string; order: string; max: number }[] = [
  {
    table: "bookmarks",
    cols: "subject, short_id, snapshot, saved_at",
    order: "saved_at DESC",
    max: LIMITS.bookmarksMax,
  },
  { table: "follows", cols: "kind, ref, created_at", order: "created_at", max: LIMITS.followsMax },
  { table: "mutes", cols: "kind, ref, created_at", order: "created_at", max: LIMITS.mutesMax },
  { table: "history", cols: "subject, short_id, read_at", order: "read_at DESC", max: LIMITS.historyMax },
];

export function linkDevice(deps: Deps, account: AccountRow, deviceId: string): SignInResult["merged"] {
  const s = db(deps);
  const home = account.home_device_id as string;
  const merged = { bookmarks: 0, follows: 0, mutes: 0 };
  s.transaction(() => {
    for (const m of MOVE) {
      const have = (
        s.prepare(`SELECT COUNT(*) AS n FROM ${m.table} WHERE device_id = ?`).get(home) as { n: number }
      ).n;
      const room = Math.max(0, m.max - have);
      const r = s
        .prepare(
          `INSERT OR IGNORE INTO ${m.table} (device_id, ${m.cols})
           SELECT ?, ${m.cols} FROM ${m.table} WHERE device_id = ? ORDER BY ${m.order} LIMIT ?`,
        )
        .run(home, deviceId, room);
      s.prepare(`DELETE FROM ${m.table} WHERE device_id = ?`).run(deviceId);
      if (m.table === "bookmarks") merged.bookmarks = r.changes;
      if (m.table === "follows") merged.follows = r.changes;
      if (m.table === "mutes") merged.mutes = r.changes;
    }
    s.prepare("UPDATE devices SET account_id = ? WHERE id = ?").run(account.id, deviceId);
  })();
  return merged;
}

// ---------------------------------------------------------------------------------------------------------
// sessions (opaque, hashed, rotating)
// ---------------------------------------------------------------------------------------------------------

const newSessionToken = () => `ses_${randomBytes(32).toString("base64url")}`;
const LABEL: Record<string, string> = { ios: "Ada iOS", android: "Ada Android", web: "Ada web" };

function openSession(deps: Deps, accountId: string, device: DeviceRef | null): SignInResult["session"] {
  const token = newSessionToken();
  const now = nowOf(deps);
  const at = nowIso(now);
  const expiresAt = nowIso(now + SESSION_TTL_MS);
  // signing in again on the same device replaces its old session (one row per device in the device list)
  if (device)
    db(deps)
      .prepare("DELETE FROM account_sessions WHERE account_id = ? AND device_id = ?")
      .run(accountId, device.id);
  db(deps)
    .prepare(
      `INSERT INTO account_sessions (id, account_id, token_hash, device_id, platform, label, created_at, rotated_at, last_used_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      newId(now),
      accountId,
      sha256Hex(token),
      device?.id ?? null,
      device?.platform ?? null,
      LABEL[device?.platform ?? "web"],
      at,
      at,
      at,
      expiresAt,
    );
  sweepExpiredSessions(deps, at);
  return { token, expiresAt };
}

/** Drops expired sessions; a device left without any session stops reading the account's data. */
function sweepExpiredSessions(deps: Deps, at: string): void {
  const dead = db(deps)
    .prepare(
      "SELECT DISTINCT account_id, device_id FROM account_sessions WHERE expires_at < ? AND device_id IS NOT NULL",
    )
    .all(at) as { account_id: string; device_id: string }[];
  db(deps).prepare("DELETE FROM account_sessions WHERE expires_at < ?").run(at);
  for (const d of dead) unlinkIfNoSession(deps, d.account_id, d.device_id);
}

export interface SessionCtx {
  sessionId: string;
  account: AccountRow;
  deviceId: string | null;
}

/** `Authorization: Bearer ses_...` -> session + account, or null. The previous token still works for two minutes after a rotation. */
export function resolveSession(deps: Deps, bearer: string | undefined): SessionCtx | null {
  const m = /^Bearer\s+(ses_[A-Za-z0-9_-]{20,100})$/.exec(bearer ?? "");
  if (!m?.[1]) return null;
  const h = sha256Hex(m[1]);
  const now = nowOf(deps);
  const row = db(deps)
    .prepare(
      `SELECT id, account_id, device_id, expires_at, last_used_at FROM account_sessions
       WHERE token_hash = @h OR (prev_hash = @h AND prev_valid_until > @now)`,
    )
    .get({ h, now: nowIso(now) }) as
    | { id: string; account_id: string; device_id: string | null; expires_at: string; last_used_at: string }
    | undefined;
  if (!row || Date.parse(row.expires_at) < now) return null;
  const account = getAccountRow(deps, row.account_id);
  if (!account) return null;
  if (now - Date.parse(row.last_used_at) > 60 * MIN) {
    db(deps).prepare("UPDATE account_sessions SET last_used_at = ? WHERE id = ?").run(nowIso(now), row.id);
    db(deps).prepare("UPDATE accounts SET last_seen_at = ? WHERE id = ?").run(nowIso(now), account.id);
  }
  return { sessionId: row.id, account, deviceId: row.device_id };
}

export function rotateSession(deps: Deps, ctx: SessionCtx): SignInResult["session"] {
  const token = newSessionToken();
  const now = nowOf(deps);
  const expiresAt = nowIso(now + SESSION_TTL_MS);
  db(deps)
    .prepare(
      `UPDATE account_sessions SET prev_hash = token_hash, prev_valid_until = ?, token_hash = ?, rotated_at = ?, last_used_at = ?, expires_at = ?
       WHERE id = ?`,
    )
    .run(nowIso(now + ROTATE_GRACE_MS), sha256Hex(token), nowIso(now), nowIso(now), expiresAt, ctx.sessionId);
  return { token, expiresAt };
}

export function listSessions(deps: Deps, ctx: SessionCtx) {
  return (
    db(deps)
      .prepare(
        "SELECT id, platform, label, created_at, last_used_at FROM account_sessions WHERE account_id = ? AND expires_at > ? ORDER BY last_used_at DESC",
      )
      .all(ctx.account.id, nowIso(nowOf(deps))) as {
      id: string;
      platform: "ios" | "android" | "web" | null;
      label: string;
      created_at: string;
      last_used_at: string;
    }[]
  ).map((r) => ({
    id: r.id,
    platform: r.platform,
    label: r.label,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    current: r.id === ctx.sessionId,
  }));
}

/** Ends one session; its device goes back to being an anonymous profile (its content stays with the account). */
export function endSession(deps: Deps, accountId: string, sessionId: string): boolean {
  const row = db(deps)
    .prepare("SELECT device_id FROM account_sessions WHERE id = ? AND account_id = ?")
    .get(sessionId, accountId) as { device_id: string | null } | undefined;
  if (!row) return false;
  db(deps).transaction(() => {
    db(deps).prepare("DELETE FROM account_sessions WHERE id = ?").run(sessionId);
    if (row.device_id) unlinkIfNoSession(deps, accountId, row.device_id);
  })();
  return true;
}
function unlinkIfNoSession(deps: Deps, accountId: string, deviceId: string): void {
  const left = db(deps)
    .prepare("SELECT 1 FROM account_sessions WHERE account_id = ? AND device_id = ? LIMIT 1")
    .get(accountId, deviceId);
  if (!left)
    db(deps)
      .prepare("UPDATE devices SET account_id = NULL WHERE id = ? AND account_id = ?")
      .run(deviceId, accountId);
}
export function endAllSessions(deps: Deps, accountId: string): void {
  db(deps).transaction(() => {
    db(deps).prepare("DELETE FROM account_sessions WHERE account_id = ?").run(accountId);
    db(deps).prepare("UPDATE devices SET account_id = NULL WHERE account_id = ?").run(accountId);
  })();
}

function completeSignIn(deps: Deps, account: AccountRow, created: boolean, device: DeviceRef): SignInResult {
  // a device that was linked to another account leaves it first (its content stays there)
  db(deps)
    .prepare("DELETE FROM account_sessions WHERE device_id = ? AND account_id <> ?")
    .run(device.id, account.id);
  const merged = linkDevice(deps, account, device.id);
  const session = openSession(deps, account.id, device);
  db(deps)
    .prepare("UPDATE accounts SET last_seen_at = ? WHERE id = ?")
    .run(nowIso(nowOf(deps)), account.id);
  return {
    session,
    account: toAccount(deps, getAccountRow(deps, account.id) as AccountRow),
    created,
    merged,
  };
}

export const accountOf = (deps: Deps, a: AccountRow): Account => toAccount(deps, a);

// ---------------------------------------------------------------------------------------------------------
// email one-time codes
// ---------------------------------------------------------------------------------------------------------

const MAIL_TEXT = {
  tr: (code: string) => ({
    subject: `Ada giriş kodunuz: ${code}`,
    text: `Ada giriş kodunuz: ${code}\n\nKod 10 dakika geçerlidir. Bu isteği siz yapmadıysanız bu iletiyi yok sayın; hesabınıza kimse giremez.\n`,
  }),
  en: (code: string) => ({
    subject: `Your Ada sign-in code: ${code}`,
    text: `Your Ada sign-in code: ${code}\n\nIt is valid for 10 minutes. If you did not ask for it, ignore this message; nobody can get into your account without it.\n`,
  }),
};

export async function requestEmailCode(
  deps: Deps,
  rt: AccountRuntime,
  email: string,
  locale?: string,
): Promise<void> {
  if (!rt.mail) throw errors.unavailable("Email sign-in is not configured");
  const hash = emailHash(deps, email);
  const now = nowOf(deps);
  const recent = db(deps)
    .prepare(
      "SELECT created_at FROM account_login_codes WHERE email_hash = ? AND created_at > ? ORDER BY created_at DESC",
    )
    .all(hash, nowIso(now - 60 * MIN)) as { created_at: string }[];
  const last = recent[0];
  if (last && now - Date.parse(last.created_at) < CODE_RESEND_MS)
    throw errors.rateLimited(
      "Wait a little before asking for another code",
      Math.ceil(CODE_RESEND_MS / 1000),
    );
  if (recent.length >= CODES_PER_HOUR)
    throw errors.rateLimited("Too many codes requested; try again later", 600);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const id = newId(now);
  // only the newest code works
  db(deps)
    .prepare("UPDATE account_login_codes SET consumed_at = ? WHERE email_hash = ? AND consumed_at IS NULL")
    .run(nowIso(now), hash);
  db(deps)
    .prepare(
      "INSERT INTO account_login_codes (id, email_hash, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(id, hash, mac(deps, "code", `${hash}:${code}`), nowIso(now), nowIso(now + CODE_TTL_MS));
  db(deps)
    .prepare("DELETE FROM account_login_codes WHERE created_at < ?")
    .run(nowIso(now - DAY));
  const msg = (locale === "en" ? MAIL_TEXT.en : MAIL_TEXT.tr)(code);
  try {
    await rt.mail.send({ to: email, ...msg });
  } catch {
    db(deps).prepare("DELETE FROM account_login_codes WHERE id = ?").run(id);
    throw errors.unavailable("Could not send the email; try again later");
  }
}

export function verifyEmailCode(
  deps: Deps,
  email: string,
  code: string,
  device: DeviceRef,
  locale?: string,
): SignInResult {
  const hash = emailHash(deps, email);
  const now = nowOf(deps);
  const row = db(deps)
    .prepare(
      `SELECT id, code_hash, attempts FROM account_login_codes
       WHERE email_hash = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < ? ORDER BY created_at DESC LIMIT 1`,
    )
    .get(hash, nowIso(now), CODE_MAX_ATTEMPTS) as
    | { id: string; code_hash: string; attempts: number }
    | undefined;
  const wrong = () => errors.unauthorized("The code is wrong or has expired");
  if (!row) throw wrong();
  if (!safeEq(row.code_hash, mac(deps, "code", `${hash}:${code}`))) {
    db(deps).prepare("UPDATE account_login_codes SET attempts = attempts + 1 WHERE id = ?").run(row.id);
    throw wrong();
  }
  // the address proved itself: forget its codes so the owner can sign in again at once
  db(deps).prepare("DELETE FROM account_login_codes WHERE email_hash = ?").run(hash);
  const { account, created } = findOrCreateByEmail(deps, email, locale);
  return completeSignIn(deps, account, created, device);
}

// ---------------------------------------------------------------------------------------------------------
// Apple / Google
// ---------------------------------------------------------------------------------------------------------

export async function oauthSignIn(
  deps: Deps,
  rt: AccountRuntime,
  provider: OAuthProvider,
  body: { idToken: string; nonce: string },
  device: DeviceRef,
): Promise<SignInResult> {
  const ids = clientIds(deps, provider);
  if (!ids.length) throw errors.unavailable(`${provider} sign-in is not enabled`);
  let who: Awaited<ReturnType<typeof verifyIdToken>>;
  try {
    who = await verifyIdToken({
      provider,
      idToken: body.idToken,
      clientIds: ids,
      nonce: body.nonce,
      now: nowOf(deps),
      ...(rt.fetchJwks ? { fetchJwks: rt.fetchJwks } : {}),
    });
  } catch (e) {
    if (e instanceof OAuthError) throw errors.unauthorized("Token rejected");
    throw errors.unavailable("Could not verify the token; try again later");
  }
  const s = db(deps);
  // an ID token signs in once: a copy captured on the wire cannot be replayed
  const seen = sha256Hex(body.idToken);
  const nowMs = nowOf(deps);
  s.prepare("DELETE FROM account_challenges WHERE expires_at < ?").run(nowIso(nowMs));
  if (s.prepare("SELECT 1 FROM account_challenges WHERE purpose = 'idtoken' AND challenge = ?").get(seen))
    throw errors.unauthorized("Token rejected");
  s.prepare(
    "INSERT INTO account_challenges (id, challenge, purpose, account_id, expires_at) VALUES (?, ?, 'idtoken', NULL, ?)",
  ).run(newId(nowMs), seen, nowIso(nowMs + 2 * 3_600_000));
  const idRow = s
    .prepare("SELECT account_id FROM account_identities WHERE provider = ? AND subject = ?")
    .get(provider, who.subject) as { account_id: string } | undefined;
  let account = idRow ? getAccountRow(deps, idRow.account_id) : undefined;
  let created = false;
  if (!account) {
    if (who.email && who.emailVerified) ({ account, created } = findOrCreateByEmail(deps, who.email));
    else {
      account = createAccount(deps, {});
      created = true;
    }
    s.prepare(
      "INSERT OR IGNORE INTO account_identities (provider, subject, account_id, created_at) VALUES (?, ?, ?, ?)",
    ).run(provider, who.subject, account.id, nowIso(nowOf(deps)));
  }
  if (!account) throw errors.internal("account missing");
  return completeSignIn(deps, account, created, device);
}

// ---------------------------------------------------------------------------------------------------------
// passkeys (WebAuthn)
// ---------------------------------------------------------------------------------------------------------

function storeChallenge(deps: Deps, purpose: "register" | "signup" | "login", accountId: string | null) {
  const now = nowOf(deps);
  const challenge = newChallenge();
  const id = newId(now);
  db(deps).prepare("DELETE FROM account_challenges WHERE expires_at < ?").run(nowIso(now));
  db(deps)
    .prepare(
      "INSERT INTO account_challenges (id, challenge, purpose, account_id, expires_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(id, challenge, purpose, accountId, nowIso(now + CHALLENGE_TTL_MS));
  return { id, challenge };
}
function takeChallenge(deps: Deps, id: string, purposes: string[]) {
  const row = db(deps).prepare("SELECT * FROM account_challenges WHERE id = ?").get(id) as
    | { challenge: string; purpose: string; account_id: string | null; expires_at: string }
    | undefined;
  db(deps).prepare("DELETE FROM account_challenges WHERE id = ?").run(id);
  if (!row || Date.parse(row.expires_at) < nowOf(deps) || !purposes.includes(row.purpose))
    throw errors.unauthorized("The passkey request expired; try again");
  return row;
}

/** Registration options: for a signed-in account (add a passkey) or, without a session, to create an account with one. */
export function passkeyRegisterOptions(deps: Deps, ctx: SessionCtx | null) {
  const rp = relyingParty(deps);
  const accountId = ctx?.account.id ?? newId(nowOf(deps));
  const c = storeChallenge(deps, ctx ? "register" : "signup", accountId);
  const exclude = ctx
    ? (
        db(deps)
          .prepare("SELECT credential_id FROM account_passkeys WHERE account_id = ?")
          .all(ctx.account.id) as { credential_id: string }[]
      ).map((r) => ({ type: "public-key", id: r.credential_id }))
    : [];
  return {
    challengeId: c.id,
    options: {
      rp: { id: rp.id, name: rp.name },
      user: {
        id: Buffer.from(accountId).toString("base64url"),
        name: ctx?.account.email_hint ?? "Ada",
        displayName: "Ada",
      },
      challenge: c.challenge,
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
      attestation: "none",
      excludeCredentials: exclude,
      timeout: 60_000,
    },
  };
}

export function passkeyRegisterVerify(
  deps: Deps,
  ctx: SessionCtx | null,
  device: DeviceRef | null,
  body: { challengeId: string; credential: Record<string, unknown>; label?: string | undefined },
): SignInResult | { account: Account } {
  const ch = takeChallenge(deps, body.challengeId, ["register", "signup"]);
  let cred: ReturnType<typeof verifyRegistration>;
  try {
    cred = verifyRegistration(body.credential, ch.challenge, relyingParty(deps));
  } catch (e) {
    if (e instanceof PasskeyError) throw errors.unauthorized("Passkey rejected");
    throw e;
  }
  if (db(deps).prepare("SELECT 1 FROM account_passkeys WHERE credential_id = ?").get(cred.credentialId))
    throw errors.conflict("This passkey is already registered");
  const label = (body.label ?? "").trim().slice(0, 60) || "Passkey";
  const add = (accountId: string) =>
    db(deps)
      .prepare(
        "INSERT INTO account_passkeys (id, account_id, credential_id, public_key, alg, sign_count, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        newId(nowOf(deps)),
        accountId,
        cred.credentialId,
        cred.publicKey,
        cred.alg,
        cred.signCount,
        label,
        nowIso(nowOf(deps)),
      );
  if (ch.purpose === "register") {
    if (!ctx || ctx.account.id !== ch.account_id) throw errors.unauthorized("Sign in first");
    add(ctx.account.id);
    return { account: toAccount(deps, ctx.account) };
  }
  if (!device) throw errors.unauthorized("Device token required");
  const account = createAccount(deps, { id: ch.account_id as string });
  add(account.id);
  return completeSignIn(deps, account, true, device);
}

export function passkeyLoginOptions(deps: Deps) {
  const c = storeChallenge(deps, "login", null);
  return {
    challengeId: c.id,
    options: {
      challenge: c.challenge,
      rpId: relyingParty(deps).id,
      userVerification: "preferred",
      allowCredentials: [],
      timeout: 60_000,
    },
  };
}

export function passkeyLoginVerify(
  deps: Deps,
  device: DeviceRef,
  body: { challengeId: string; credential: Record<string, unknown> },
): SignInResult {
  const ch = takeChallenge(deps, body.challengeId, ["login"]);
  const id = typeof body.credential.id === "string" ? body.credential.id : "";
  const row = db(deps).prepare("SELECT * FROM account_passkeys WHERE credential_id = ?").get(id) as
    | { id: string; account_id: string; public_key: string; sign_count: number }
    | undefined;
  const bad = () => errors.unauthorized("Passkey rejected");
  if (!row) throw bad();
  let count: number;
  try {
    count = verifyAssertion(
      body.credential as Parameters<typeof verifyAssertion>[0],
      { publicKey: row.public_key, signCount: row.sign_count },
      ch.challenge,
      relyingParty(deps),
    );
  } catch (e) {
    if (e instanceof PasskeyError) throw bad();
    throw e;
  }
  db(deps)
    .prepare("UPDATE account_passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?")
    .run(count, nowIso(nowOf(deps)), row.id);
  const account = getAccountRow(deps, row.account_id);
  if (!account) throw bad();
  return completeSignIn(deps, account, false, device);
}

// ---------------------------------------------------------------------------------------------------------
// export, deletion, admin
// ---------------------------------------------------------------------------------------------------------

export function exportAccount(deps: Deps, ctx: SessionCtx): AccountExport {
  return {
    schema: "ada.account-export.v1",
    exportedAt: nowIso(nowOf(deps)),
    account: toAccount(deps, ctx.account),
    sessions: listSessions(deps, ctx),
    data: exportDevice(deps, ctx.account.home_device_id as string),
  };
}

/** Deletes the account, every session / passkey / identity and the synced content (the home device cascades). Devices stay anonymous. */
export function deleteAccount(deps: Deps, accountId: string): void {
  const a = getAccountRow(deps, accountId);
  if (!a) return;
  db(deps).transaction(() => {
    db(deps).prepare("UPDATE devices SET account_id = NULL WHERE account_id = ?").run(accountId);
    db(deps)
      .prepare("DELETE FROM account_login_codes WHERE email_hash = ?")
      .run(a.email_hash ?? "");
    db(deps).prepare("DELETE FROM accounts WHERE id = ?").run(accountId); // sessions, passkeys, identities cascade
    if (a.home_device_id) {
      db(deps)
        .prepare("UPDATE notification_log SET device_id = NULL, push_token_id = NULL WHERE device_id = ?")
        .run(a.home_device_id);
      db(deps).prepare("DELETE FROM devices WHERE id = ?").run(a.home_device_id);
    }
  })();
}

export function adminStats(deps: Deps, rt: AccountRuntime) {
  const n = (sql: string, ...p: unknown[]) =>
    (
      db(deps)
        .prepare(sql)
        .get(...p) as { n: number }
    ).n;
  const byProvider: Record<string, number> = {
    email: n("SELECT COUNT(*) AS n FROM accounts WHERE email_hash IS NOT NULL"),
    passkey: n("SELECT COUNT(DISTINCT account_id) AS n FROM account_passkeys"),
  };
  for (const r of db(deps)
    .prepare("SELECT provider, COUNT(*) AS n FROM account_identities GROUP BY provider")
    .all() as {
    provider: string;
    n: number;
  }[])
    byProvider[r.provider] = r.n;
  return {
    accounts: n("SELECT COUNT(*) AS n FROM accounts"),
    newLast7d: n("SELECT COUNT(*) AS n FROM accounts WHERE created_at > ?", nowIso(nowOf(deps) - 7 * DAY)),
    activeSessions: n("SELECT COUNT(*) AS n FROM account_sessions WHERE expires_at > ?", nowIso(nowOf(deps))),
    byProvider,
    providersEnabled: providers(deps, rt),
  };
}
