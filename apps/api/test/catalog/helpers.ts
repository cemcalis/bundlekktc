import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { vi } from "vitest";
import { loadConfig } from "../../src/config";
import { createDb } from "../../src/db";
import { initSchema } from "../../src/db/push";
import { seedDemoLarge } from "../../src/db/seed/index";
import catalogPlugin from "../../src/modules/catalog";
import feedPlugin from "../../src/modules/feed";
import profilePlugin from "../../src/modules/profile";

export const NOW = new Date("2026-11-26T09:00:00.000Z");

/** Seeded in-memory API with profile + feed + catalog; the clock is frozen one hour after the seed. */
export async function makeCatalogApp() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW.getTime() + 3_600_000);
  const db = createDb(":memory:");
  await initSchema(db.sqlite);
  seedDemoLarge(db, { now: NOW });
  const app: FastifyInstance = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("config", { ...loadConfig(), NODE_ENV: "test" });
  app.decorate("ada", db);
  await app.register(profilePlugin);
  await app.register(feedPlugin);
  await app.register(catalogPlugin);
  await app.ready();
  return {
    app,
    db,
    close: async () => {
      await app.close();
      vi.useRealTimers();
    },
  };
}

export async function newDevice(app: FastifyInstance) {
  const res = await app.inject({ method: "POST", url: "/v1/devices", payload: { platform: "web" } });
  const b = res.json() as { deviceId: string; token: string };
  return { id: b.deviceId, h: { authorization: `Bearer ${b.token}` } };
}
