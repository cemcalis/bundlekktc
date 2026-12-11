import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import { fakeClock } from "../../src/lib/time";
import type { Fetcher } from "../../src/modules/services/http";
import servicesPlugin from "../../src/modules/services/index";
import { RehberService } from "../../src/modules/services/service";
import { MemorySnapshotStore } from "../../src/modules/services/store";

export const fx = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../fixtures/services/${name}`, import.meta.url)), "utf8");

export type Routes = Record<
  string,
  (url: string) => { status?: number; body?: string; headers?: Record<string, string> } | Error
>;

/** Offline fetcher: first matching substring route wins; unmatched URLs fail like a network error. */
export function mockFetcher(routes: Routes) {
  const calls: Array<{ url: string; lastModified?: string | null }> = [];
  const fetcher: Fetcher = async (url, opts) => {
    calls.push({ url, lastModified: opts?.lastModified });
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) throw new Error(`offline: no route for ${url}`);
    const r = (routes[key] as (u: string) => ReturnType<Routes[string]>)(url);
    if (r instanceof Error) throw r;
    const status = r.status ?? 200;
    return { status, ok: status >= 200 && status < 400, text: r.body ?? "", headers: r.headers ?? {} };
  };
  return { fetcher, calls };
}

export const NOW = Date.parse("2026-11-26T09:00:00Z"); // 11:00 Europe/Nicosia

export function happyRoutes(): Routes {
  return {
    "api.met.no": () => ({
      body: fx("met-lefkosa.json"),
      headers: {
        expires: new Date(NOW + 20 * 60_000).toUTCString(),
        "last-modified": "Thu, 26 Nov 2026 08:50:00 GMT",
      },
    }),
    "tcmb.gov.tr/kurlar/today.xml": () => ({ body: fx("tcmb-today.xml") }),
    "tcmb.gov.tr/kurlar/2026": () => ({ status: 404 }),
    "api.gold-api.com": () => ({
      body: fx("gold-api-xau.json").replace(/"updatedAt":"[^"]*"/, '"updatedAt":"2026-11-26T08:59:00Z"'),
    }),
    "kteb.org": () => ({ body: fx("kteb-dplist.html") }),
  };
}

export async function makeApp(routes: Routes, store = new MemorySnapshotStore()) {
  const clock = fakeClock(NOW);
  const { fetcher, calls } = mockFetcher(routes);
  const service = new RehberService({ store, fetcher, clock });
  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("ada", { sqlite: null } as never);
  app.decorate("config", { NODE_ENV: "test", ADA_ADMIN_TOKEN: "t".repeat(20) } as never);
  await app.register(servicesPlugin, { service, jobs: false });
  await app.ready();
  return { app, service, store, clock, calls };
}
