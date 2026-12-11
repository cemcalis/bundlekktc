import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { loadConfig } from "../../src/config";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { fakeClock } from "../../src/lib/time";
import accountsPlugin from "../../src/modules/accounts";
import { memoryMail } from "../../src/modules/accounts/mail";
import { noopLogger } from "../../src/modules/content/types";
import profilePlugin from "../../src/modules/profile";
import { newDevice } from "../profile/helpers";

export const T0 = Date.parse("2026-12-08T09:00:00.000Z");
export { newDevice };

export async function makeAccountsEnv(config: Record<string, unknown> = {}) {
  const db = await createTestDb();
  seedDemo(db, { now: new Date(T0) });
  const clock = fakeClock(T0);
  const cfg = {
    ...loadConfig(),
    NODE_ENV: "test" as const,
    ADA_ADMIN_TOKEN: "admin-token-0123456789",
    ...config,
  };
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("config", cfg);
  app.decorate("ada", db);
  await app.register(profilePlugin, { clock });
  await app.register(accountsPlugin, { clock });
  const mail = memoryMail();
  app.accounts.mail = mail;
  await app.ready();
  const deps = { db, config: cfg, clock, log: noopLogger };
  const post = (url: string, h: Record<string, string> | undefined, payload?: unknown) =>
    app.inject({ method: "POST", url, headers: h, payload: payload as object });
  const get = (url: string, h?: Record<string, string>) => app.inject({ method: "GET", url, headers: h });
  /** Requests a code and reads it from the in-memory outbox. */
  const codeFor = async (email: string) => {
    const r = await post("/v1/accounts/email/request", undefined, { email });
    if (r.statusCode !== 202) throw new Error(`request ${r.statusCode} ${r.body}`);
    return /\b(\d{6})\b/.exec((mail.outbox.at(-1) as { text: string }).text)?.[1] as string;
  };
  const signIn = async (email: string, device: { h: Record<string, string> }) => {
    clock.advance(31_000); // past the per-address resend gap
    const code = await codeFor(email);
    const r = await post("/v1/accounts/email/verify", device.h, { email, code });
    if (r.statusCode !== 200) throw new Error(`verify ${r.statusCode} ${r.body}`);
    const body = r.json();
    return { body, sh: { authorization: `Bearer ${body.session.token}` } };
  };
  return {
    db,
    app,
    clock,
    deps,
    mail,
    post,
    get,
    codeFor,
    signIn,
    close: async () => {
      await app.close();
      db.close();
    },
  };
}
export type AccountsEnv = Awaited<ReturnType<typeof makeAccountsEnv>>;
