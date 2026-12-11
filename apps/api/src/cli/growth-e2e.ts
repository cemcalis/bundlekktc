/**
 * End-to-end check of the accounts flow over real HTTP, with the dev mail transport (docs/GROWTH.md):
 *   anonymous device A saves + follows -> sign in with an emailed code -> account created, A merged ->
 *   anonymous device B signs in with a second code -> B sees A's saves -> export -> sign out -> delete -> gone.
 *
 * Run: `ADA_DB_PATH=$PWD/.tmp/growth/e2e.db pnpm --filter @ada/api exec tsx src/cli/growth-e2e.ts`
 * Uses its own server on a random port and the throwaway database in ADA_DB_PATH (default .tmp/growth/e2e.db, deleted at
 * the start). Never touches apps/api/data. Takes ~35 s because the per-address resend gap is 30 s (that is part of the check).
 */
import { mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { buildApp } from "../app";
import { devMail } from "../modules/accounts/mail";

const dbPath = resolve(process.env.ADA_DB_PATH ?? "../../.tmp/growth/e2e.db");
if (dbPath.includes("/apps/api/data/")) throw new Error("refusing to use the real database");
mkdirSync(dirname(dbPath), { recursive: true });
for (const ext of ["", "-wal", "-shm"]) rmSync(dbPath + ext, { force: true });

let failed = 0;
const step = (name: string, ok: boolean, extra = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
};

// the dev transport prints the code to the console: capture that text, exactly what a developer would read
let console_ = "";
const app = await buildApp({
  logger: false,
  config: {
    NODE_ENV: "development",
    ADA_DB_PATH: dbPath,
    ADA_INGEST_ENABLED: false,
    ADA_INGEST_ON_BOOT: false,
    ADA_PUSH_ENABLED: false,
    ADA_SEED_DEMO_ON_EMPTY: true,
    ADA_ADMIN_TOKEN: "e2e-admin-token-0123456789",
  } as never,
});
app.accounts.mail = devMail((s) => {
  console_ += s;
});
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;

// biome-ignore lint/suspicious/noExplicitAny: test script reads untyped JSON
type Json = Record<string, any>;
async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: Json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* empty or non-JSON */
  }
  return { status: res.status, json };
}
const device = async (platform: string) =>
  (await call("POST", "/v1/devices", undefined, { platform })).json.token as string;
const codeFor = async (email: string) => {
  console_ = "";
  const r = await call("POST", "/v1/accounts/email/request", undefined, { email });
  if (r.status !== 202) throw new Error(`request code: ${r.status}`);
  const code = /\b(\d{6})\b/.exec(console_)?.[1];
  if (!code) throw new Error("dev transport printed no code");
  return code;
};

try {
  const providers = await call("GET", "/v1/accounts/providers");
  step(
    "providers: email on with the dev transport, Apple/Google off",
    providers.json.email === true && providers.json.apple === false && providers.json.google === false,
  );

  const story = (
    app.ada.sqlite.prepare("SELECT short_id AS s FROM stories WHERE state='visible' LIMIT 1").get() as {
      s: string;
    }
  ).s;
  const topic = (app.ada.sqlite.prepare("SELECT slug FROM topics LIMIT 1").get() as { slug: string }).slug;

  const a = await device("ios");
  await call("PUT", "/v1/devices/me/bookmarks", a, { subject: "story", shortId: story });
  await call("PUT", "/v1/devices/me/follows", a, { kind: "topic", ref: topic });

  const email = "e2e.growth@example.com";
  const v1 = await call("POST", "/v1/accounts/email/verify", a, { email, code: await codeFor(email) });
  step("sign in with the emailed code creates the account", v1.status === 200 && v1.json.created === true);
  step(
    "anonymous saves and follows merge into it",
    v1.json.merged?.bookmarks === 1 && v1.json.merged?.follows === 1,
    JSON.stringify(v1.json.merged),
  );
  step(
    "the address is masked, never echoed",
    v1.json.account?.emailHint === "e***@example.com" && !JSON.stringify(v1.json).includes(email),
  );
  const sa = v1.json.session.token as string;

  const reuse = await call("POST", "/v1/accounts/email/verify", a, { email, code: "000000" });
  step("a wrong code is refused", reuse.status === 400 || reuse.status === 401, String(reuse.status));

  console.log("...waiting 31 s (per-address resend gap)");
  await new Promise((r) => setTimeout(r, 31_000));

  const b = await device("web");
  step(
    "device B starts empty",
    ((await call("GET", "/v1/devices/me/bookmarks", b)).json.items ?? []).length === 0,
  );
  const v2 = await call("POST", "/v1/accounts/email/verify", b, { email, code: await codeFor(email) });
  step(
    "device B signs in to the SAME account",
    v2.status === 200 && v2.json.created === false && v2.json.account.id === v1.json.account.id,
  );
  step(
    "device B now sees device A's saved story",
    ((await call("GET", "/v1/devices/me/bookmarks", b)).json.items ?? []).length === 1,
  );
  step(
    "device B now sees the follow",
    ((await call("GET", "/v1/devices/me/follows", b)).json.items ?? []).length === 1,
  );

  const sessions = (await call("GET", "/v1/accounts/sessions", sa)).json.items as Json[];
  step(
    "two devices are listed, one is current",
    sessions.length === 2 && sessions.filter((s) => s.current).length === 1,
  );

  const exp = await call("GET", "/v1/accounts/export", sa);
  step(
    "export is JSON, includes the save, excludes the address",
    exp.status === 200 &&
      exp.json.schema === "ada.account-export.v1" &&
      exp.json.data?.bookmarks?.length === 1 &&
      !JSON.stringify(exp.json).includes(email),
  );

  const out = await call("POST", "/v1/accounts/signout", v2.json.session.token, { all: false });
  step(
    "device B signs out (session gone, its data stays with the account)",
    out.status === 204 && (await call("GET", "/v1/accounts/me", v2.json.session.token)).status === 401,
  );

  const del = await call("DELETE", "/v1/accounts/me", sa);
  step("deleting the account answers 204", del.status === 204);
  step("the session no longer works", (await call("GET", "/v1/accounts/me", sa)).status === 401);
  const left = app.ada.sqlite
    .prepare(
      "SELECT (SELECT COUNT(*) FROM accounts) AS a, (SELECT COUNT(*) FROM account_sessions) AS s, (SELECT COUNT(*) FROM account_identities) AS i",
    )
    .get() as Json;
  step("no account rows remain", left.a === 0 && left.s === 0 && left.i === 0, JSON.stringify(left));
  step(
    "device A is a normal anonymous profile again",
    (await call("GET", "/v1/devices/me", a)).status === 200,
  );
} catch (e) {
  failed++;
  console.error("ERROR", e);
} finally {
  await app.close();
  for (const ext of ["", "-wal", "-shm"]) rmSync(dbPath + ext, { force: true });
}
console.log(failed === 0 ? "\ngrowth e2e: ALL PASS" : `\ngrowth e2e: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
