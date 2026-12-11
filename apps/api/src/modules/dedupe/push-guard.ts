import type Database from "better-sqlite3";
import { StoryCollapser } from "./collapse";
import { buildDoc, type Doc, Idf } from "./features";
import { decidePair } from "./model";

/**
 * Push dedupe: a reader must never be pushed the same story twice, nor a development of a story pushed a moment ago
 * unless it is materially new. The per-device `story:<id>` collapse key already stops a repeat of one story id; this
 * guard covers what it cannot see: a story that absorbed (merged) an already pushed story, and a near-duplicate
 * story that clustering has not folded yet.
 */
export const PUSH_GUARD = {
  /** window in which an already pushed story blocks its duplicates */
  duplicateWindowH: 48,
  /** window in which an already pushed story blocks its non-material developments */
  developmentCooldownH: 12,
} as const;

export interface PushSuppression {
  reason: "merged-sibling-pushed" | "duplicate-story-pushed" | "development-cooldown";
  otherStoryId: string;
}

interface StoryLead {
  id: string;
  lang: string;
  region: string;
  published_at: string;
  title: string;
  excerpt: string;
  source_id: string;
  url: string;
  author: string | null;
}
const LEAD_SQL = `SELECT s.id, a.lang, a.region, a.published_at, a.title, a.excerpt, a.source_id, a.url, a.author
  FROM stories s JOIN articles a ON a.id = s.lead_article_id WHERE s.id = ?`;

const docOf = (sqlite: Database.Database, storyId: string): Doc | null => {
  const r = sqlite.prepare(LEAD_SQL).get(storyId) as StoryLead | undefined;
  return r
    ? buildDoc({
        id: r.id,
        lang: r.lang,
        region: r.region,
        publishedAt: Date.parse(r.published_at),
        title: r.title,
        excerpt: r.excerpt,
        sourceId: r.source_id,
        url: r.url,
        author: r.author,
      })
    : null;
};

/** Returns why pushing `storyId` now would repeat an earlier push, or null when it is fine to push. */
export function pushSuppression(
  sqlite: Database.Database,
  storyId: string,
  nowMs: number,
): PushSuppression | null {
  let hasCampaigns = true;
  try {
    sqlite.prepare("SELECT 1 FROM push_campaigns LIMIT 1").get();
  } catch {
    hasCampaigns = false;
  }
  if (!hasCampaigns) return null;

  // 1. a story that was folded into this one has been pushed
  const sibling = sqlite
    .prepare(
      `SELECT c.story_id AS id FROM push_campaigns c JOIN stories m ON m.id = c.story_id
       WHERE m.merged_into = ? AND c.kind = 'auto' AND c.state = 'sent' LIMIT 1`,
    )
    .get(storyId) as { id: string } | undefined;
  if (sibling) return { reason: "merged-sibling-pushed", otherStoryId: sibling.id };

  // 2. a near-duplicate / development of a recently pushed story
  const since = new Date(nowMs - PUSH_GUARD.duplicateWindowH * 3_600_000).toISOString();
  const pushed = sqlite
    .prepare(
      `SELECT story_id AS id, sent_at FROM push_campaigns
       WHERE kind = 'auto' AND state = 'sent' AND story_id IS NOT NULL AND story_id <> ? AND sent_at >= ?
       ORDER BY sent_at DESC LIMIT 40`,
    )
    .all(storyId, since) as { id: string; sent_at: string }[];
  if (pushed.length === 0) return null;
  const me = docOf(sqlite, storyId);
  if (!me) return null;
  const docs = pushed
    .map((p) => ({ p, d: docOf(sqlite, p.id) }))
    .filter((x): x is { p: (typeof pushed)[number]; d: Doc } => x.d !== null);
  const idf = new Idf();
  idf.add(me);
  for (const x of docs) idf.add(x.d);
  for (const { p, d } of docs) {
    const dec = decidePair(me, d, idf);
    if (dec.verdict === "same") return { reason: "duplicate-story-pushed", otherStoryId: p.id };
    if (dec.verdict === "related") {
      const ageH = (nowMs - Date.parse(p.sent_at)) / 3_600_000;
      // materially new = a different kind of event or different figures; anything else is the same news again
      const material = dec.f.numConf || dec.f.classConf;
      if (ageH < PUSH_GUARD.developmentCooldownH && !material)
        return { reason: "development-cooldown", otherStoryId: p.id };
    }
  }
  // 3. the story-level model (centroids + guards, the same net the feeds use) says it is a pushed story's twin
  try {
    const col = new StoryCollapser(sqlite);
    for (const { p } of docs) col.adopt(p.id);
    const twin = col.duplicateOf(storyId);
    if (twin) return { reason: "duplicate-story-pushed", otherStoryId: twin.winner };
  } catch {
    // never block a push on a failure of the net
  }
  return null;
}
