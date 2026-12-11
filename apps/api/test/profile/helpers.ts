import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { loadConfig } from "../../src/config";
import type { AdaDb } from "../../src/db";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { fakeClock } from "../../src/lib/time";
import type { Deps } from "../../src/modules/content/types";
import { noopLogger } from "../../src/modules/content/types";
import profilePlugin from "../../src/modules/profile";

export const T0 = Date.parse("2026-11-26T09:00:00.000Z");

export async function makeProfileEnv() {
  const db = await createTestDb();
  seedDemo(db, { now: new Date(T0) });
  const clock = fakeClock(T0);
  const config = { ...loadConfig(), NODE_ENV: "test" as const };
  const deps: Deps = { db, config, clock, log: noopLogger };
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("config", config);
  app.decorate("ada", db);
  await app.register(profilePlugin, { clock });
  await app.ready();
  return {
    db,
    deps,
    clock,
    app,
    close: async () => {
      await app.close();
      db.close();
    },
  };
}
export type ProfileEnv = Awaited<ReturnType<typeof makeProfileEnv>>;

export async function newDevice(app: FastifyInstance, platform = "ios") {
  const res = await app.inject({ method: "POST", url: "/v1/devices", payload: { platform } });
  if (res.statusCode !== 201) throw new Error(`create failed ${res.statusCode} ${res.body}`);
  const body = res.json() as { deviceId: string; token: string };
  return { id: body.deviceId, token: body.token, h: { authorization: `Bearer ${body.token}` } };
}
export const count = (db: AdaDb, table: string, where = "1=1", ...args: unknown[]) =>
  (db.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get(...args) as { n: number }).n;
