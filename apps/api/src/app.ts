import { fileURLToPath } from "node:url";
import { brand } from "@ada/shared/brand";
import autoload from "@fastify/autoload";
import compress from "@fastify/compress";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { type Config, loadConfig } from "./config";
import { type AdaDb, createDb } from "./db";
import { migrateDb, seedDemoIfEmpty } from "./db/bootstrap";
import { installErrorHandler } from "./lib/errors";

declare module "fastify" {
  interface FastifyInstance {
    config: Config;
    ada: AdaDb;
  }
}

export interface BuildAppOptions {
  /** Partial config overrides (merged over the parsed environment). */
  config?: Partial<Config>;
  /** Inject an existing db (tests); otherwise one is created from config.ADA_DB_PATH. */
  db?: AdaDb;
  logger?: FastifyServerOptions["logger"];
}

export type App = FastifyInstance;

export async function buildApp(opts: BuildAppOptions = {}) {
  const config: Config = { ...loadConfig(), ...opts.config };
  const isDev = config.NODE_ENV === "development";

  const app = Fastify({
    logger:
      opts.logger ??
      (config.NODE_ENV === "test"
        ? false
        : {
            level: config.LOG_LEVEL,
            ...(isDev && process.stdout.isTTY ? { transport: { target: "pino-pretty" } } : {}),
          }),
    genReqId: () => crypto.randomUUID(),
    trustProxy: !isDev,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const ada = opts.db ?? createDb(config.ADA_DB_PATH);
  if (!opts.db && config.NODE_ENV !== "test") {
    const { adopted } = migrateDb(ada);
    app.log.info({ adopted, db: config.ADA_DB_PATH }, "database ready");
    if (config.NODE_ENV === "development" && config.ADA_SEED_DEMO_ON_EMPTY && !config.ADA_INGEST_ON_BOOT) {
      const n = seedDemoIfEmpty(ada);
      if (n !== null)
        app.log.info({ stories: n }, "empty database: demo data seeded (ADA_SEED_DEMO_ON_EMPTY)");
    }
  }
  app.decorate("config", config);
  app.decorate("ada", ada);
  app.addHook("onClose", async () => {
    if (!opts.db) ada.close();
  });

  // Consistent error envelope { error: { code, message, details? } }: AppError.status, zod -> 422 validation_failed.
  installErrorHandler(app);

  // images (/v1/img) are embedded by the web origin (different port/host), so CORP must allow cross-origin
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  });
  await app.register(cors, { origin: isDev ? true : [config.ADA_PUBLIC_URL] });
  await app.register(compress);
  await app.register(rateLimit, {
    global: true,
    max: config.ADA_RATE_LIMIT_PER_MIN,
    timeWindow: "1 minute",
    allowList: (req) => req.url === "/health" || req.url === "/ready",
  });

  await app.register(swagger, {
    openapi: {
      info: { title: `${brand.name} API`, version: "0.0.0", description: `${brand.tagline_en}` },
      servers: [{ url: config.ADA_API_URL }],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  // Every src/modules/<name>/index.ts is a Fastify plugin; adding a module never edits this file.
  await app.register(autoload, {
    dir: fileURLToPath(new URL("./modules", import.meta.url)),
    indexPattern: /^index\.(ts|js|mjs)$/,
    // Only a module's index file is a plugin. Helper files and sub-directories (adapters/, normalize/, cli/ ...)
    // are plain code and must never be loaded as plugins; modules register their own sub-plugins from index.ts.
    scriptPattern: /^index\.(ts|js|mjs)$/,
    maxDepth: 1,
    ignorePattern: /\.(test|spec)\./,
    dirNameRoutePrefix: false,
  });

  return app;
}
