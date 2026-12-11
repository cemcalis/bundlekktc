import { afterAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../src/db/testing";
import { clusterBatch } from "../../src/modules/cluster";
import { addArticle, addSource, BASE } from "./helpers";
import { EN_TR_PAIRS, KNOWN_HARD, LABELED, NEAR_MISSES } from "./labeled-set";
import real from "./real-titles.json" with { type: "json" };

async function run(items: typeof LABELED) {
  const h = await createTestDb();
  for (const s of ["a", "b", "c", "d", "cm"]) addSource(h, s);
  const ids = new Map<number, string>();
  const eventStart = new Map<string, number>();
  items.forEach((it, i) => {
    const start = eventStart.get(it.event) ?? BASE + (eventStart.size % 20) * 7 * 60_000;
    eventStart.set(it.event, start);
    ids.set(
      i,
      addArticle(h, {
        source: it.source,
        title: it.title,
        excerpt: it.excerpt,
        at: start + it.min * 60_000,
        region: it.region,
        lang: it.lang,
      }),
    );
  });
  clusterBatch(h);
  const story = new Map<number, string>();
  for (const [i, id] of ids) {
    story.set(
      i,
      (h.sqlite.prepare("SELECT story_id FROM articles WHERE id = ?").get(id) as { story_id: string })
        .story_id,
    );
  }
  return { h, story };
}

describe("clustering precision/recall on the labeled set", () => {
  const closers: (() => void)[] = [];
  afterAll(() => {
    for (const c of closers) c();
  });

  it("keeps pairwise precision and recall high", async () => {
    const { h, story } = await run(LABELED);
    closers.push(h.close);
    let tp = 0;
    let fp = 0;
    let fn = 0;
    const bad: string[] = [];
    const hard = new Set(KNOWN_HARD.flat());
    for (let i = 0; i < LABELED.length; i++) {
      for (let j = i + 1; j < LABELED.length; j++) {
        if (
          hard.has((LABELED[i] as (typeof LABELED)[number]).event) &&
          hard.has((LABELED[j] as (typeof LABELED)[number]).event)
        )
          continue;
        const same =
          (LABELED[i] as (typeof LABELED)[number]).event === (LABELED[j] as (typeof LABELED)[number]).event;
        const merged = story.get(i) === story.get(j);
        if (same && merged) tp++;
        else if (!same && merged) {
          fp++;
          bad.push(`FP: ${LABELED[i]?.title} | ${LABELED[j]?.title}`);
        } else if (same && !merged) {
          fn++;
          bad.push(`FN: ${LABELED[i]?.title} | ${LABELED[j]?.title}`);
        }
      }
    }
    const precision = tp / (tp + fp);
    const recall = tp / (tp + fn);
    console.log(
      `labeled: tp=${tp} fp=${fp} fn=${fn} precision=${precision.toFixed(3)} recall=${recall.toFixed(3)}`,
      bad,
    );
    expect(precision).toBeGreaterThanOrEqual(0.97);
    expect(recall).toBeGreaterThanOrEqual(0.85);
  });

  it("never merges the listed near-misses", async () => {
    const { h, story } = await run(LABELED);
    closers.push(h.close);
    for (const [x, y] of NEAR_MISSES) {
      const ix = LABELED.findIndex((l) => l.event === x);
      const iy = LABELED.findIndex((l) => l.event === y);
      expect(story.get(ix), `${x} vs ${y}`).not.toBe(story.get(iy));
    }
  });

  it("does not merge English and Turkish versions of the same event", async () => {
    const pair = EN_TR_PAIRS[0] as (typeof EN_TR_PAIRS)[number];
    const { h, story } = await run([pair.tr, pair.en]);
    closers.push(h.close);
    expect(story.get(0)).not.toBe(story.get(1));
  });

  it("real feed titles stay (almost) all separate", async () => {
    const h = await createTestDb();
    closers.push(h.close);
    addSource(h, "a");
    for (const [i, r] of real.entries()) {
      addArticle(h, { source: "a", title: r.title, excerpt: r.excerpt, at: BASE + i * 60_000 });
    }
    clusterBatch(h);
    const stories = (h.sqlite.prepare("SELECT count(*) AS n FROM stories").get() as { n: number }).n;
    console.log(`real titles: ${real.length} articles -> ${stories} stories`);
    expect(stories / real.length).toBeGreaterThanOrEqual(0.9);
  });
});
