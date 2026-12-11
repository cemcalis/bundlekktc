import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdaDb } from "../../src/db";
import { createTestDb } from "../../src/db/testing";
import { loadPins } from "../../src/modules/cluster/pins";
import {
  attachArticle,
  createStoryFor,
  mergeStories,
  recomputeStory,
  undoMerge,
} from "../../src/modules/cluster/service";
import { listStoryMerges } from "../../src/modules/cluster/story-merges";
import { runStoryPass } from "../../src/modules/cluster/story-pass";
import { contentHash, storeEmbeddings } from "../../src/modules/dedupe/embed";
import type { LabelledPair } from "../../src/modules/dedupe/pairs";
import { loadFixtureArticles } from "../../src/modules/dedupe/replay";
import {
  type LabelledStoryPair,
  loadStoryPairs,
  loadStoryVectors,
} from "../../src/modules/dedupe/story-pairs";

const F = resolve(__dirname, "../fixtures/dedupe");
const pairs = loadStoryPairs(`${F}/story-pairs.jsonl`);
const vectors = loadStoryVectors(`${F}/story-vectors.json`);
const pick = (re: RegExp): LabelledStoryPair => {
  const p = pairs.find((x) => re.test(`${x.a.title} || ${x.b.title}`));
  if (!p) throw new Error(`fixture pair not found: ${re}`);
  return p;
};
const COW = pick(/Çiğ köfteciler birbirine girdi! 7 yaralı!/);
const OPEN_CLOSE = pick(/Borsa güne yükselişle başladı \|\| Borsa günü yükselişle tamamladı/);
const PROV = pick(/18 il için sarı kod! .* \|\| 19 il için/);
const EVENTS = [COW, OPEN_CLOSE, PROV];

let h: AdaDb;
let now: number;
const storyOf = new Map<string, string>();

beforeAll(async () => {
  h = await createTestDb();
  const arts = EVENTS.flatMap((p) => [...p.a.arts, ...p.b.arts]);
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
  for (const p of EVENTS)
    for (const s of [p.a, p.b]) {
      const sid = createStoryFor(h, (s.arts[0] as { id: string }).id);
      for (const a of s.arts.slice(1)) attachArticle(h, sid, a.id, null);
      recomputeStory(h, sid);
      storyOf.set(s.id, sid);
    }
  now = Math.max(...arts.map((a) => Date.parse(a.at))) + 3_600_000;
});
afterAll(() => h.close());

const state = (id: string) =>
  h.sqlite
    .prepare("SELECT state, merged_into AS mergedInto, article_count AS n FROM stories WHERE id = ?")
    .get(id) as {
    state: string;
    mergedInto: string | null;
    n: number;
  };
const sid = (s: { id: string }) => storyOf.get(s.id) as string;

describe("story-level merge pass", () => {
  it("merges the same event worded differently, keeps different reports apart, and audits the merge", async () => {
    const st = await runStoryPass(h, { now, recentH: undefined as never });
    expect(st.merged).toBeGreaterThanOrEqual(1);
    const a = state(sid(COW.a));
    const b = state(sid(COW.b));
    expect([a.state, b.state].sort()).toEqual(["merged", "visible"]);
    const [kept, dropped] = a.state === "visible" ? [sid(COW.a), sid(COW.b)] : [sid(COW.b), sid(COW.a)];
    expect(state(dropped).mergedInto).toBe(kept);
    expect(state(kept).n).toBe(COW.a.arts.length + COW.b.arts.length);
    // the opening and the day-end market report, and 18 vs 19 provinces: never merged
    for (const p of [OPEN_CLOSE, PROV]) {
      expect(state(sid(p.a)).state).toBe("visible");
      expect(state(sid(p.b)).state).toBe("visible");
    }
    expect(st.vetoed["session-slot"] ?? 0).toBeGreaterThan(0);
    const log = listStoryMerges(h.sqlite) as { kind: string; keptId: string; droppedId: string; p: number }[];
    expect(log.length).toBe(1);
    expect(log[0]).toMatchObject({ kind: "pass", keptId: kept, droppedId: dropped });
    expect(log[0]?.p).toBeGreaterThan(0.9);
  });

  it("is idempotent: a second pass merges nothing more", async () => {
    const st = await runStoryPass(h, { now });
    expect(st.merged).toBe(0);
  });

  it("undo restores the absorbed story with its own articles and pins the two sides apart", async () => {
    const dropped = (listStoryMerges(h.sqlite)[0] as { droppedId: string }).droppedId;
    const kept = (listStoryMerges(h.sqlite)[0] as { keptId: string }).keptId;
    const r = undoMerge(h, dropped);
    expect(r.from).toBe(kept);
    expect(state(dropped).state).toBe("visible");
    expect(state(dropped).mergedInto).toBeNull();
    expect(state(kept).state).toBe("visible");
    expect(state(kept).n + state(dropped).n).toBe(COW.a.arts.length + COW.b.arts.length);
    expect(loadPins(h.sqlite).size).toBeGreaterThan(0);
    expect((listStoryMerges(h.sqlite)[0] as { undoneAt: string | null }).undoneAt).not.toBeNull();
    // never merged again, by the pass either
    const st = await runStoryPass(h, { now });
    expect(st.merged).toBe(0);
    expect(st.skipped["pinned-apart"] ?? 0).toBeGreaterThan(0);
    expect(() => undoMerge(h, dropped)).toThrow();
  });

  it("featured / pinned stories are never touched", async () => {
    h.sqlite.prepare("UPDATE stories SET is_featured = 1 WHERE id = ?").run(sid(COW.a));
    const st = await runStoryPass(h, { now, dryRun: true });
    expect(st.pairs.some((x) => x.keep === sid(COW.a) || x.drop === sid(COW.a))).toBe(false);
    expect(st.skipped.manual ?? 0).toBeGreaterThan(0);
    h.sqlite.prepare("UPDATE stories SET is_featured = 0 WHERE id = ?").run(sid(COW.a));
  });

  it("records when both stories were already pushed, and keeps the pushed one as the survivor", async () => {
    const ins = h.sqlite.prepare(
      `INSERT INTO push_campaigns (id, kind, tier, story_id, title, body, state, created_by, created_at, sent_at)
       VALUES (?, 'auto', 'breaking', ?, 't', 'b', 'sent', 'test', ?, ?)`,
    );
    const at = new Date(now).toISOString();
    ins.run("c1", sid(COW.a), at, at);
    ins.run("c2", sid(COW.b), at, at);
    // clear the pin written by the undo so the pass may merge again
    h.sqlite.prepare("DELETE FROM settings WHERE key = 'dedupe.apart'").run();
    const st = await runStoryPass(h, { now });
    expect(st.merged).toBe(1);
    const row = listStoryMerges(h.sqlite)[0] as { pushedBoth: number; undoneAt: string | null };
    expect(row.pushedBoth).toBe(1);
    expect(row.undoneAt).toBeNull();
  });

  it("merging a merged story's survivor re-points earlier redirects (no chains)", () => {
    const [x, y] = [sid(OPEN_CLOSE.a), sid(OPEN_CLOSE.b)];
    const z = sid(PROV.a);
    mergeStories(h, x, y); // y -> x
    mergeStories(h, z, x); // x -> z, and y must now point at z
    expect(state(y).mergedInto).toBe(z);
    expect(state(x).mergedInto).toBe(z);
  });
});
