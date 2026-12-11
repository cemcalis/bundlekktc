import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import * as S from "../src/contract";

const load = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));

const golden: Record<string, z.ZodType> = {
  config: S.ConfigResponseSchema,
  "story-card": S.StoryCardSchema,
  "story-listing": S.StoryListingSchema,
  "article-card": S.ArticleCardSchema,
  "article-listing": S.ArticleListingSchema,
  "home-feed": S.HomeFeedSchema,
  "story-detail": S.StoryDetailSchema,
  "article-detail": S.ArticleDetailSchema,
  source: S.PublicSourceSchema,
  search: S.SearchResponseSchema,
  suggest: S.SuggestResponseSchema,
  weather: S.WeatherSchema,
  fx: S.FxSchema,
  gold: S.GoldSchema,
  prayer: S.PrayerSchema,
  pharmacies: S.PharmaciesSchema,
  holidays: S.HolidaysSchema,
  emergency: S.EmergencySchema,
  outages: S.OutagesSchema,
  digest: S.DigestSchema,
  "device-create": S.DeviceCreateSchema,
  "device-created": S.DeviceCreatedSchema,
  profile: S.ProfileSchema,
  "device-export": S.DeviceExportSchema,
  "push-token": S.PushTokenInputSchema,
  "ask-request": S.AskRequestSchema,
  "ask-answered": S.AskResponseSchema,
  "ask-refused": S.AskResponseSchema,
  "event-batch": S.EventBatchSchema,
  report: S.ReportCreateSchema,
  takedown: S.TakedownCreateSchema,
  "takedown-ack": S.TakedownAckSchema,
  error: S.ErrorResponseSchema,
};

describe("golden fixtures", () => {
  it.each(Object.entries(golden))(
    "%s parses and is a fixed point (all defaults explicit)",
    (name, schema) => {
      const json = load(name);
      const parsed = schema.parse(json);
      expect(parsed).toEqual(json);
    },
  );
});

describe("contract invariants", () => {
  const story = load("story-card") as Record<string, unknown>;
  it("rejects a story card without sources", () => {
    expect(S.StoryCardSchema.safeParse({ ...story, sources: [] }).success).toBe(false);
  });
  it("rejects publisher-looking short ids and bad slugs", () => {
    expect(S.StoryCardSchema.safeParse({ ...story, shortId: "ABC" }).success).toBe(false);
    expect(S.StoryCardSchema.safeParse({ ...story, slug: "Büyük Haber" }).success).toBe(false);
  });
  it("key points must carry evidence", () => {
    expect(S.KeyPointSchema.safeParse({ text: "x", evidence: [] }).success).toBe(false);
  });
  it("Ask requires literal consent", () => {
    const ask = load("ask-request") as Record<string, unknown>;
    expect(S.AskRequestSchema.safeParse({ ...ask, consent: false }).success).toBe(false);
    expect(S.AskRequestSchema.safeParse({ ...ask, question: "x" }).success).toBe(false);
  });
  it("event batches are capped and props limited", () => {
    const b = load("event-batch") as { events: unknown[] };
    const many = Array.from({ length: 51 }, () => b.events[0]);
    expect(S.EventBatchSchema.safeParse({ ...b, events: many }).success).toBe(false);
    const props = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, 1]));
    expect(
      S.EventBatchSchema.safeParse({ ...b, events: [{ ...(b.events[0] as object), props }] }).success,
    ).toBe(false);
  });
  it("takedown needs affirmation and a scope", () => {
    const t = load("takedown") as Record<string, unknown>;
    expect(S.TakedownCreateSchema.safeParse({ ...t, affirmAuthority: false }).success).toBe(false);
    expect(S.TakedownCreateSchema.safeParse({ ...t, scope: [] }).success).toBe(false);
  });
  it("page query clamps via schema", () => {
    expect(S.PageQuerySchema.parse({}).limit).toBe(20);
    expect(S.PageQuerySchema.safeParse({ limit: "51" }).success).toBe(false);
    expect(S.PageQuerySchema.parse({ limit: "7" }).limit).toBe(7);
  });
  it("prefs default to the legal-safe values", () => {
    const p = S.PrefsSchema.parse({});
    expect(p.push.breaking).toBe(false);
    expect(p.push.maxPerDay).toBe(3);
    expect(p.push.quietHours).toEqual({ enabled: true, from: "23:00", to: "07:00" });
    expect(p.region).toBe("kktc");
  });
});
