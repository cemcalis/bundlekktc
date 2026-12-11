import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { loadConfig } from "../../src/config";
import { createDb } from "../../src/db";
import { initSchema } from "../../src/db/push";
import { seedDemoLarge } from "../../src/db/seed/index";
import { installErrorHandler } from "../../src/lib/errors";
import { fakeClock } from "../../src/lib/time";
import gamesPlugin from "../../src/modules/games";

export const NOW = new Date("2026-11-26T09:00:00.000Z");

export async function makeGamesApp(opts: { seed?: boolean; now?: Date; salt?: string } = {}) {
  const db = createDb(":memory:");
  await initSchema(db.sqlite);
  if (opts.seed !== false) seedDemoLarge(db, { now: NOW });
  const clock = fakeClock((opts.now ?? NOW).getTime());
  const app: FastifyInstance = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  installErrorHandler(app);
  app.decorate("config", { ...loadConfig(), NODE_ENV: "test" });
  app.decorate("ada", db);
  await app.register(gamesPlugin, { clock, salt: opts.salt });
  await app.ready();
  return { app, db, clock, close: () => app.close() };
}
