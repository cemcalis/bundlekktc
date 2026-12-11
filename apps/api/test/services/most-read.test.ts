import { describe, expect, it } from "vitest";
import { createTestDb } from "../../src/db/testing";
import { queryMostRead } from "../../src/modules/services/most-read";

const NOW = Date.parse("2026-12-05T10:00:00Z");

async function setup() {
  const h = await createTestDb();
  const ins = h.sqlite.prepare(
    `INSERT INTO stories (id, short_id, slug, category, region, original_title, title_fold, first_published_at, last_published_at, state, created_at, updated_at)
     VALUES (?, ?, ?, 'gundem', 'kktc', 'T', 't', '2026-12-05T08:00:00Z', '2026-12-05T08:00:00Z', ?, '2026-12-05T08:00:00Z', '2026-12-05T08:00:00Z')`,
  );
  ins.run("id-a", "AAAAAA", "a", "visible");
  ins.run("id-b", "BBBBBB", "b", "visible");
  ins.run("id-c", "CCCCCC", "c", "hidden");
  ins.run("id-d", "DDDDDD", "d", "visible");
  const add = h.sqlite.prepare(
    `INSERT INTO analytics_daily (day, metric, dim_kind, dim_value, channel, count, uniques) VALUES (?, ?, 'story', ?, ?, ?, 1)`,
  );
  return { h, add };
}

describe("queryMostRead (real counters only)", () => {
  it("returns only stories with enough real reads, ranked, visible, folded by id or short id", async () => {
    const { h, add } = await setup();
    add.run("2026-12-05", "story_view", "AAAAAA", "web", 30);
    add.run("2026-12-04", "story_view", "id-a", "ios", 5);
    add.run("2026-12-05", "story_open", "BBBBBB", "web", 12);
    add.run("2026-12-05", "story_view", "CCCCCC", "web", 99); // hidden story
    add.run("2026-12-05", "story_view", "DDDDDD", "web", 3); // below the minimum
    add.run("2026-12-01", "story_view", "BBBBBB", "web", 500); // outside the 48 h window
    const r = queryMostRead(h.sqlite, NOW);
    expect(r).toEqual([
      { shortId: "AAAAAA", reads: 35 },
      { shortId: "BBBBBB", reads: 12 },
    ]);
  });

  it("is empty on a quiet day and never invents entries", async () => {
    const { h } = await setup();
    expect(queryMostRead(h.sqlite, NOW)).toEqual([]);
  });

  it("caps the list at topN", async () => {
    const { h, add } = await setup();
    add.run("2026-12-05", "story_view", "AAAAAA", "web", 20);
    add.run("2026-12-05", "story_view", "BBBBBB", "web", 15);
    expect(queryMostRead(h.sqlite, NOW, { topN: 1 })).toHaveLength(1);
  });
});
