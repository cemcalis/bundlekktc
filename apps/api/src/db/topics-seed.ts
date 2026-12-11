import { foldTr, TOPIC_SEEDS } from "@ada/shared";
import type { AdaDb } from "./index";
import { newId, nowIso } from "./util";

/**
 * Idempotently insert the built-in topic catalogue (places, themes, orgs) so rule-based story topics and /v1/topics work on
 * a real database, not only on the demo seed. Existing rows (by slug) are never touched. Returns the number inserted.
 */
export function ensureTopicSeeds(handle: AdaDb): number {
  const ins = handle.sqlite.prepare(
    `INSERT OR IGNORE INTO topics (id, slug, kind, name_tr, name_en, district_id, aliases, seeded, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  );
  const now = nowIso();
  let n = 0;
  handle.sqlite.transaction(() => {
    for (const t of TOPIC_SEEDS) {
      const r = ins.run(
        newId(),
        t.slug,
        t.kind,
        t.tr,
        t.en,
        t.districtId ?? null,
        JSON.stringify((t.aliases ?? []).map(foldTr)),
        now,
      );
      n += r.changes;
    }
  })();
  return n;
}
