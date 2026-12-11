import { resolve } from "node:path";
import { createTranslator } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { attachArticle, createStoryFor, recomputeStory } from "../../src/modules/cluster/service";
import { StoryCollapser } from "../../src/modules/dedupe/collapse";
import { contentHash, storeEmbeddings } from "../../src/modules/dedupe/embed";
import type { LabelledPair } from "../../src/modules/dedupe/pairs";
import { loadFixtureArticles } from "../../src/modules/dedupe/replay";
import {
  type LabelledStoryPair,
  loadStoryPairs,
  loadStoryVectors,
} from "../../src/modules/dedupe/story-pairs";
import type { FeedEnv } from "../../src/modules/feed/ctx";
import { relatedStories } from "../../src/modules/feed/detail";
import { forYouPage } from "../../src/modules/feed/foryou";
import { buildHome } from "../../src/modules/feed/home";
import { listStories } from "../../src/modules/feed/queries";
import { StorySeen } from "../../src/modules/feed/seen";
import { feedItems } from "../../src/modules/seo/feeds";
import { makeSeededApp, NOW } from "./helpers";

/**
 * Feed-level near-duplicate collapse ("+N more sources"): two stories that clustering did not fold (different
 * headlines, same event) must not both reach any surface. Real labelled story pairs with their stored bge-m3 vectors.
 */
const F = resolve(__dirname, "../fixtures/dedupe");
const pairs = loadStoryPairs(`${F}/story-pairs.jsonl`);
const vectors = loadStoryVectors(`${F}/story-vectors.json`);
const pick = (re: RegExp): LabelledStoryPair => {
  const p = pairs.find((x) => re.test(`${x.a.title} || ${x.b.title}`));
  if (!p) throw new Error(`fixture pair not found: ${re}`);
  return p;
};
const TWIN = pick(/Amazon, Eşref Tek dizisinden ilk fragmanı.*\|\| Eşref Tek dizisinden ilk fragman geldi/);
const APART = pick(/Borsa güne yükselişle başladı \|\| Borsa günü yükselişle tamamladı/);

let ctx: Awaited<ReturnType<typeof makeSeededApp>>;
const storyOf = new Map<string, string>();

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  ctx = await makeSeededApp();
  const h = ctx.app.ada;
  const sides = [TWIN, APART].flatMap((p) => [p.a, p.b]);
  // fresh and in order: shift the labelled articles so the latest one is 25 minutes old
  const arts = sides.flatMap((s) => s.arts);
  for (const [i, p] of [TWIN, APART].entries()) {
    const own = [p.a, p.b].flatMap((s) => s.arts);
    const shift = NOW.getTime() - (25 + i * 5) * 60_000 - Math.max(...own.map((a) => Date.parse(a.at)));
    for (const a of own) a.at = new Date(Date.parse(a.at) + shift).toISOString();
  }
  loadFixtureArticles(
    h,
    arts.map((a, n) => ({ n, kind: "x", label: "s", baseSame: false, a, b: a }) as LabelledPair),
  );
  storeEmbeddings(
    h.sqlite,
    "bge-m3",
    arts.map((a) => ({
      id: a.id,
      hash: contentHash("bge-m3", a.title),
      vec: vectors.get(a.id) as Float32Array,
    })),
  );
  for (const s of sides) {
    const sid = createStoryFor(h, (s.arts[0] as { id: string }).id);
    for (const a of s.arts.slice(1)) attachArticle(h, sid, a.id, null);
    recomputeStory(h, sid);
    h.sqlite.prepare("UPDATE stories SET indexable = 1, heat = 95 WHERE id = ?").run(sid);
    storyOf.set(s.id, sid);
  }
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.close();
});

const sid = (s: { id: string }) => storyOf.get(s.id) as string;
const env = (profile: FeedEnv["profile"] = null): FeedEnv => ({
  sqlite: ctx.app.ada.sqlite,
  config: ctx.app.config,
  t: createTranslator("tr"),
  locale: "tr",
  now: NOW.getTime(),
  profile,
});
const COLS =
  "s.id, s.short_id, s.slug, s.category, s.region, s.lead_article_id, s.first_article_id, s.original_title, s.neutral_title, s.article_count, s.source_count, s.first_published_at, s.last_published_at, s.heat, s.is_breaking, s.breaking_at, s.is_featured, s.sensitive_class, s.election_political, s.ai_blocked, s.districts, s.indexable, s.state";
const rowOf = (id: string) =>
  ctx.app.ada.sqlite.prepare(`SELECT ${COLS} FROM stories s WHERE s.id = ?`).get(id) as Parameters<
    StorySeen["accept"]
  >[0];
const both = (ids: string[], a: string, b: string) => ids.includes(a) && ids.includes(b);
const exactlyOne = (ids: string[], a: string, b: string) =>
  Number(ids.includes(a)) + Number(ids.includes(b)) === 1;

describe("feed-level collapse of the same event", () => {
  it("the collapser recognises the twin stories and keeps the opening / day-end reports apart", () => {
    const c = new StoryCollapser(ctx.app.ada.sqlite);
    c.adopt(sid(TWIN.a));
    expect(c.duplicateOf(sid(TWIN.b))?.winner).toBe(sid(TWIN.a));
    const d = new StoryCollapser(ctx.app.ada.sqlite);
    d.adopt(sid(APART.a));
    expect(d.duplicateOf(sid(APART.b))).toBeNull();
  });

  it("StorySeen hides the twin, credits its sources to the winner and never touches the apart pair", () => {
    const seen = new StorySeen(env());
    const a = rowOf(sid(TWIN.a));
    const b = rowOf(sid(TWIN.b));
    expect(seen.take([a, b]).map((r) => r.id)).toEqual([a.id]);
    expect(seen.collapsed.get(b.id)).toBe(a.id);
    // "+N more sources": the winner's count is the union of both stories' outlets
    expect(a.source_count).toBe(new Set([...TWIN.a.srcs, ...TWIN.b.srcs]).size);
    const apart = new StorySeen(env()).take([rowOf(sid(APART.a)), rowOf(sid(APART.b))]);
    expect(apart.length).toBe(2);
  });

  it("topics / latest listing (listStories)", () => {
    const rows = listStories(env(), {}, { limit: 60 }).rows;
    const ids = rows.map((r) => r.id);
    expect(both(ids, sid(TWIN.a), sid(TWIN.b))).toBe(false);
    expect(exactlyOne(ids, sid(TWIN.a), sid(TWIN.b))).toBe(true);
    expect(both(ids, sid(APART.a), sid(APART.b))).toBe(true);
  });

  it("popular listing", () => {
    const ids = listStories(env(), { sort: "popular", windowMs: 36 * 3_600_000 }, { limit: 60 }).rows.map(
      (r) => r.id,
    );
    expect(both(ids, sid(TWIN.a), sid(TWIN.b))).toBe(false);
    expect(exactlyOne(ids, sid(TWIN.a), sid(TWIN.b))).toBe(true);
  });

  it("home shelves", () => {
    const region = (TWIN.a.arts[0] as { region?: string }).region ?? "kktc";
    const home = buildHome(env(), { region: region as "kktc" });
    const ids: string[] = [];
    for (const s of home.sections) if ("stories" in s) ids.push(...s.stories.map((c) => c.id));
    expect(both(ids, sid(TWIN.a), sid(TWIN.b))).toBe(false);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("for-you", () => {
    const page = forYouPage(env({ deviceId: "dev-collapse", follows: [], mutes: [] }), { limit: 60 });
    const ids = (page?.rows ?? []).map((r) => r.id);
    expect(both(ids, sid(TWIN.a), sid(TWIN.b))).toBe(false);
  });

  it("related stories of one twin never list the other", () => {
    const rel = relatedStories(env(), rowOf(sid(TWIN.a)), 12).map((r) => r.id);
    expect(rel).not.toContain(sid(TWIN.b));
    expect(rel).not.toContain(sid(TWIN.a));
  });

  it("search", async () => {
    const q = encodeURIComponent("Eşref Tek fragman");
    const r = await ctx.app.inject({ method: "GET", url: `/v1/search?q=${q}&type=stories&limit=30` });
    expect(r.statusCode).toBe(200);
    const ids = (r.json() as { stories: { id: string }[] }).stories.map((s) => s.id);
    expect(both(ids, sid(TWIN.a), sid(TWIN.b))).toBe(false);
  });

  it("RSS / Atom / JSON feed items", () => {
    const items = feedItems({ db: ctx.app.ada, config: ctx.app.config } as never, {}, 60) as {
      id?: string;
      link?: string;
      title?: string;
    }[];
    const linkOf = (id: string) => rowOf(id).short_id;
    const hit = (id: string) => items.some((i) => `${i.id ?? ""} ${i.link ?? ""}`.includes(linkOf(id)));
    expect(hit(sid(TWIN.a)) && hit(sid(TWIN.b))).toBe(false);
  });

  // not covered here: the widget builds its list from three listStories calls with an id-only seen set
  // (feed/widget.ts); it is outside this module's paths, see docs/DEVIATIONS.md.
});
