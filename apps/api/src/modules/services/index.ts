import {
  EmergencySchema,
  FxRateSchema,
  FxSchema,
  FxWideSchema,
  GoldSchema,
  HolidaysSchema,
  OutagesSchema,
  PharmaciesSchema,
  PharmacySchema,
  PrayerSchema,
  ServiceDistrictQuerySchema,
  WeatherSchema,
} from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { type CacheControlOpts, sendCacheable } from "../../lib/http-cache";
import { memoryStore, Scheduler } from "../../lib/scheduler";
import { checkAdminAuth } from "../admin/auth";
import { logModeration } from "../admin/settings";
import { inFxWorkingHours } from "./fx";
import { MOST_READ_MIN_READS, queryMostRead } from "./most-read";
import { IsoDateSchema } from "./schemas";
import { RehberService, SCHEDULED_DISTRICTS } from "./service";
import { type SnapshotStore, SqliteSnapshotStore } from "./store";

export interface ServicesPluginOptions {
  /** Test hooks. */
  service?: RehberService;
  store?: SnapshotStore;
  /** Force scheduler on/off (default: on unless NODE_ENV=test or ADA_SERVICES_JOBS=0). */
  jobs?: boolean;
}

const OverviewSchema = z.object({
  district: z.string(),
  generatedAt: z.string(),
  degraded: z.array(z.string()),
  weather: z
    .object({
      tempC: z.number(),
      condition: z.string(),
      conditionLabel: z.string(),
      minC: z.number().nullable(),
      maxC: z.number().nullable(),
      stale: z.boolean(),
      fetchedAt: z.string(),
    })
    .nullable(),
  fx: z.object({ stale: z.boolean(), fetchedAt: z.string(), rates: z.array(FxRateSchema) }).nullable(),
  prayer: z.object({ date: z.string(), next: PrayerSchema.shape.next, times: PrayerSchema.shape.times }),
  pharmacies: z.object({ count: z.number(), stale: z.boolean(), date: z.string() }).nullable(),
});
const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

/** Cache policy per kind: fresh payloads are cacheable; stale ones are re-checked quickly. */
const cc = (maxAge: number, swr: number, stale: boolean): CacheControlOpts =>
  stale
    ? { maxAge: 30, sMaxAge: 30, staleWhileRevalidate: 60, staleIfError: 3600 }
    : { maxAge, sMaxAge: maxAge, staleWhileRevalidate: swr, staleIfError: 86_400 };

const plugin: FastifyPluginAsyncZod<ServicesPluginOptions> = async (app, opts) => {
  const svc =
    opts.service ??
    new RehberService({
      store: opts.store ?? new SqliteSnapshotStore(app.ada.sqlite),
      log: { warn: (o, m) => app.log.warn(o, m) },
    });
  const tag = ["services"];
  const q = { querystring: ServiceDistrictQuerySchema };

  /** Map AppError (status/code) into the shared envelope; req.query is parsed by the route schema. */
  const guard = (fn: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    (async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        return await fn(req, reply);
      } catch (e) {
        const err = e as { status?: number; code?: string; message?: string };
        if (err.status && err.code)
          return reply
            .status(err.status)
            .send({ error: { code: err.code, message: err.message ?? err.code } });
        throw e;
      }
    }) as never;

  app.get(
    "/v1/services/overview",
    {
      schema: {
        tags: tag,
        summary: "Widgets strip: weather, FX, next prayer, duty-pharmacy count",
        ...q,
        response: { 200: OverviewSchema },
      },
    },
    guard(async (req, reply) => {
      const o = await svc.overview((req.query as { district: string }).district);
      const stale = o.degraded.length > 0 || !!o.weather?.stale || !!o.fx?.stale;
      return sendCacheable(req, reply, OverviewSchema.parse(o), cc(60, 120, stale));
    }),
  );

  app.get(
    "/v1/services/weather",
    {
      schema: {
        tags: tag,
        summary: "Weather: current, 48 h hourly, 7 d daily (MET Norway, CC BY 4.0)",
        ...q,
        response: { 200: WeatherSchema },
      },
    },
    guard(async (req, reply) => {
      const w = await svc.weather((req.query as { district: string }).district);
      return sendCacheable(req, reply, WeatherSchema.parse(w), {
        ...cc(300, 600, w.stale),
        lastModified: w.fetchedAt ? Date.parse(w.fetchedAt) : undefined,
      });
    }),
  );

  app.get(
    "/v1/services/fx",
    {
      schema: {
        tags: tag,
        summary: "TRY exchange rates (TCMB, ECB fallback). codes=all adds JPY, CNY, RUB, ...",
        querystring: z.object({ codes: z.enum(["core", "all"]).default("core") }),
        response: { 200: z.union([FxSchema, FxWideSchema]) },
      },
    },
    guard(async (req, reply) => {
      const all = (req.query as { codes: string }).codes === "all";
      const fx = all ? FxWideSchema.parse(await svc.fxWide()) : FxSchema.parse(await svc.fx());
      return sendCacheable(req, reply, fx, {
        ...cc(300, 600, fx.stale),
        lastModified: Date.parse(fx.fetchedAt),
      });
    }),
  );

  app.get(
    "/v1/services/gold",
    {
      schema: {
        tags: tag,
        summary: "Indicative gold prices (gram, çeyrek, yarım, tam, ons)",
        response: { 200: GoldSchema },
      },
    },
    guard(async (req, reply) => {
      const g = GoldSchema.parse(await svc.gold());
      return sendCacheable(req, reply, g, {
        ...cc(300, 600, g.stale),
        lastModified: Date.parse(g.fetchedAt),
      });
    }),
  );

  app.get(
    "/v1/services/prayer",
    {
      schema: {
        tags: tag,
        summary: "Prayer times (computed, Diyanet method)",
        querystring: ServiceDistrictQuerySchema.extend({ date: IsoDateSchema.optional() }),
        response: { 200: PrayerSchema },
      },
    },
    guard(async (req, reply) => {
      const { district, date } = req.query as { district: string; date?: string };
      return sendCacheable(req, reply, PrayerSchema.parse(svc.prayer(district, date)), {
        maxAge: 60,
        sMaxAge: 60,
        staleWhileRevalidate: 300,
      });
    }),
  );

  app.get(
    "/v1/services/pharmacies",
    {
      schema: {
        tags: tag,
        summary: "Duty pharmacies per district and day (KTEB)",
        querystring: ServiceDistrictQuerySchema.extend({ date: IsoDateSchema.optional() }),
        response: { 200: PharmaciesSchema },
      },
    },
    guard(async (req, reply) => {
      const { district, date } = req.query as { district: string; date?: string };
      const p = PharmaciesSchema.parse(await svc.pharmacies(district, date));
      return sendCacheable(req, reply, p, {
        ...cc(600, 1800, p.stale),
        lastModified: Date.parse(p.fetchedAt),
      });
    }),
  );

  app.get(
    "/v1/services/holidays",
    {
      schema: {
        tags: tag,
        summary: "KKTC public holidays 2026-2030",
        querystring: z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() }),
        response: { 200: HolidaysSchema },
      },
    },
    guard(async (req, reply) => {
      const h = HolidaysSchema.parse(svc.holidays((req.query as { year?: number }).year));
      return sendCacheable(req, reply, h, { maxAge: 3600, sMaxAge: 3600, staleWhileRevalidate: 86_400 });
    }),
  );

  app.get(
    "/v1/services/emergency",
    {
      schema: {
        tags: tag,
        summary: "Emergency numbers and key contacts",
        response: { 200: EmergencySchema },
      },
    },
    guard(async (req, reply) =>
      sendCacheable(req, reply, EmergencySchema.parse(svc.emergency()), {
        maxAge: 3600,
        sMaxAge: 3600,
        staleWhileRevalidate: 86_400,
      }),
    ),
  );

  app.get(
    "/v1/services/outages",
    {
      schema: {
        tags: tag,
        summary: "Outages (link-out; empty list is a designed state)",
        response: { 200: OutagesSchema },
      },
    },
    guard(async (req, reply) =>
      sendCacheable(req, reply, OutagesSchema.parse(svc.outages()), { maxAge: 300, sMaxAge: 300 }),
    ),
  );

  app.get(
    "/v1/services/links",
    { schema: { tags: tag, summary: "Link-outs: outages (+ classifier topic hint), flights, ferries" } },
    guard(async (req, reply) => sendCacheable(req, reply, svc.links(), { maxAge: 3600, sMaxAge: 3600 })),
  );

  // "En çok okunan" label source: real reads only (see most-read.ts). Needs the app DB, so test apps without it skip it.
  if (app.hasDecorator("ada")) {
    const MostReadSchema = z.object({
      generatedAt: z.string(),
      minReads: z.number(),
      items: z.array(z.object({ shortId: z.string(), reads: z.number() })),
    });
    app.get(
      "/v1/services/most-read",
      {
        schema: {
          tags: tag,
          summary: "Most-read story short ids of the last 48 h (real analytics counters, min reads applied)",
          response: { 200: MostReadSchema },
        },
      },
      async (req, reply) => {
        const now = Date.now();
        const body = {
          generatedAt: new Date(now).toISOString(),
          minReads: MOST_READ_MIN_READS,
          items: queryMostRead(app.ada.sqlite, now),
        };
        return sendCacheable(req, reply, MostReadSchema.parse(body), cc(300, 600, false));
      },
    );
  }

  // Admin-entered duty pharmacies (stub: the admin module may re-wire auth and mount its own route).
  app.post(
    "/v1/admin/services/pharmacies",
    {
      schema: {
        tags: ["admin"],
        summary: "Replace the duty-pharmacy list of one day (bearer ADA_ADMIN_TOKEN)",
        body: z.object({ date: IsoDateSchema, items: z.array(PharmacySchema).max(200) }),
        response: {
          200: z.object({ ok: z.literal(true), count: z.number() }),
          401: ErrorSchema,
          503: ErrorSchema,
        },
      },
    },
    async (req, reply) => {
      // Admin module auth (constant-time, 401 when the token is unset => admin disabled).
      const auth = checkAdminAuth(app.config, req.headers.authorization);
      if (!auth.ok) return reply.status(401).send({ error: { code: "unauthorized", message: auth.message } });
      await svc.setAdminPharmacies({
        date: req.body.date,
        items: req.body.items,
        verifiedAt: new Date().toISOString(),
      });
      try {
        logModeration(
          { db: app.ada, clock: { now: () => Date.now() } },
          {
            actor: auth.actor,
            action: "services.pharmacies.set",
            subjectKind: "services",
            subjectId: req.body.date,
            detail: { count: req.body.items.length },
          },
        );
      } catch (err) {
        app.log.warn({ err: String(err) }, "moderation log write failed");
      }
      return { ok: true as const, count: req.body.items.length };
    },
  );

  // ---------- scheduler ----------
  const jobsOn = opts.jobs ?? (app.config.NODE_ENV !== "test" && process.env.ADA_SERVICES_JOBS !== "0");
  if (jobsOn) {
    const sched = new Scheduler({
      store: memoryStore(),
      onError: (name, err) => app.log.warn({ job: name, err: String(err) }, "services job failed"),
    });
    for (const d of SCHEDULED_DISTRICTS)
      sched.add({
        name: `services:weather:${d}`,
        everyMs: 30 * 60_000,
        jitterMs: 60_000,
        timeoutMs: 30_000,
        run: async () => void (await svc.refreshWeather(d)),
      });
    sched.add({
      name: "services:fx",
      everyMs: 15 * 60_000,
      jitterMs: 30_000,
      timeoutMs: 30_000,
      run: async () => {
        // 15-minute cadence only inside weekday working hours; one refresh per 3 h otherwise.
        const now = Date.now();
        if (inFxWorkingHours(now) || Math.floor(now / 900_000) % 12 === 0) {
          await svc.refreshFx();
          await svc.refreshGold();
        }
      },
    });
    sched.add({
      name: "services:pharmacies:daily",
      dailyAt: ["00:05", "06:00"],
      timeoutMs: 60_000,
      run: async () => void (await svc.refreshPharmacies()),
    });
    sched.add({
      name: "services:pharmacies:hourly",
      everyMs: 3600_000,
      jitterMs: 120_000,
      timeoutMs: 60_000,
      run: async () => void (await svc.pharmacies("lefkosa").catch(() => null)),
    });
    app.addHook("onReady", async () => {
      await sched.start();
      // Warm the caches in the background so the first /overview after boot is already served from the store.
      for (const d of ["lefkosa", "girne", "gazimagusa"]) void svc.weather(d).catch(() => undefined);
      void svc.fx().catch(() => undefined);
      void svc.pharmacies("lefkosa").catch(() => undefined);
    });
    app.addHook("onClose", async () => {
      await sched.stop(2000);
    });
  }
};

export default plugin;
