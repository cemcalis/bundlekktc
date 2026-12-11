import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { loadConfig } from "../../config";
import feedPlugin from "../../modules/feed";
import searchPlugin from "../../modules/search";
import { createDb } from "../index";

/** Verification helper: serves only feed + search over ADA_DB_PATH (PORT, default random). Not used in production. */
const app = Fastify({ logger: false });
app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);
app.decorate("config", { ...loadConfig(), NODE_ENV: "test" });
app.decorate("ada", createDb(process.env.ADA_DB_PATH ?? "./data/ada.db"));
await app.register(feedPlugin);
await app.register(searchPlugin);
await app.listen({ port: Number(process.env.PORT ?? 0), host: "127.0.0.1" });
console.log(`listening ${JSON.stringify(app.server.address())}`);
