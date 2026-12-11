import { CATEGORIES, MAIN_DISTRICTS, type StoryCard } from "@ada/shared";
import { dataOwnerId } from "../accounts/link";
import { emptyProfile, type ForYouCandidate, type ForYouProfile, rankForYou } from "../rank/foryou";
import type { FeedEnv } from "./ctx";
import { decodeCursor, encodeCursor } from "./cursor";
import { placeholders, STORY_COLS, type StoryRow } from "./mapper";
import { muteConditions } from "./queries";
import { getSnapshot, StorySeen } from "./seen";

/** Cold start: the district chosen in onboarding/settings counts even before any explicit follow. */
function implicitDistrict(env: FeedEnv, deviceId: string): string[] {
  const raw = env.sqlite.prepare("SELECT prefs FROM devices WHERE id = ?").pluck().get(deviceId) as
    | string
    | undefined;
  try {
    const d = raw ? (JSON.parse(raw) as { district?: string | null }).district : null;
    return d ? [d] : [];
  } catch {
    return [];
  }
}

function toProfile(env: FeedEnv): ForYouProfile {
  const p = env.profile;
  const set = (list: { kind: string; ref: string }[], k: string) =>
    new Set(list.filter((x) => x.kind === k).map((x) => x.ref));
  const base = emptyProfile();
  if (!p) return base;
  // category affinity from the last 60 reads
  const reads = env.sqlite
    .prepare(
      `SELECT s.category AS c, count(*) AS n FROM (SELECT short_id FROM history WHERE device_id = ? ORDER BY read_at DESC LIMIT 60) h
       JOIN stories s ON s.short_id = h.short_id GROUP BY s.category`,
    )
    .all(dataOwnerId(env.sqlite, p.deviceId)) as { c: string; n: number }[];
  const total = reads.reduce((a, r) => a + r.n, 0);
  const affinity: Record<string, number> = {};
  for (const r of reads) affinity[r.c] = Math.min(1, 0.3 + (r.n / Math.max(1, total)) * 1.4);
  return {
    ...base,
    followSources: set(p.follows, "source"),
    followTopics: new Set([
      ...set(p.follows, "topic"),
      ...[...set(p.follows, "author")].map((k) => `author:${k}`),
    ]),
    followDistricts: new Set([...set(p.follows, "district"), ...implicitDistrict(env, p.deviceId)]),
    followCategories: set(p.follows, "category"),
    mutedSources: set(p.mutes, "source"),
    mutedTopics: new Set([
      ...set(p.mutes, "topic"),
      ...[...set(p.mutes, "author")].map((k) => `author:${k}`),
    ]),
    mutedCategories: set(p.mutes, "category"),
    mutedDistricts: set(p.mutes, "district"),
    categoryAffinity: affinity,
    region: "kktc",
  };
}

const reasonTopicName = (env: FeedEnv, ref: string): string => {
  if (!ref.startsWith("author:")) return ref;
  const n = env.sqlite
    .prepare("SELECT author FROM articles WHERE author_key = ? LIMIT 1")
    .pluck()
    .get(ref.slice(7));
  return (n as string | undefined) ?? ref.slice(7);
};
const categoryName = (env: FeedEnv, slug: string) => {
  const c = CATEGORIES.find((x) => x.slug === slug);
  return c ? (env.locale === "tr" ? c.tr : c.en) : slug;
};
const districtName = (env: FeedEnv, id: string) => {
  const d = MAIN_DISTRICTS.find((x) => x.id === id);
  return d ? (env.locale === "tr" ? d.tr : d.en) : id;
};

/** Personalized page: scores the last 48 h of stories with rankForYou and pages through the ranking (offset cursor). */
export function forYouPage(
  env: FeedEnv,
  page: { cursor?: string; limit: number },
): { rows: StoryRow[]; nextCursor: string | null; reasons: Map<string, StoryCard["reason"]> } | null {
  const cur = decodeCursor(page.cursor);
  if (page.cursor && (!cur || !("o" in cur))) return null;
  const snap = getSnapshot(cur?.k);
  const seen = new StorySeen(env, { served: snap ?? [] });
  // with a live snapshot the ranking is re-read and the served stories are skipped (rank changes cannot repeat items);
  // without one the offset is the only memory there is
  const offset = cur && "o" in cur && !snap ? cur.o : 0;
  const profile = toProfile(env);
  const where = ["s.state = 'visible'", "s.last_published_at >= ?"];
  const params: unknown[] = [new Date(env.now - 48 * 3_600_000).toISOString()];
  muteConditions(env, where, params);
  const rows = env.sqlite
    .prepare(
      `SELECT ${STORY_COLS} FROM stories s WHERE ${where.join(" AND ")} ORDER BY s.last_published_at DESC LIMIT 400`,
    )
    .all(...params) as StoryRow[];
  if (rows.length === 0) return { rows: [], nextCursor: null, reasons: new Map() };
  const ids = rows.map((r) => r.id);
  const srcs = env.sqlite
    .prepare(
      `SELECT sa.story_id, a.source_id, a.id, a.author_key FROM story_articles sa JOIN articles a ON a.id = sa.article_id WHERE sa.story_id IN (${placeholders(ids.length)}) AND a.state = 'visible'`,
    )
    .all(...ids) as { story_id: string; source_id: string; id: string; author_key: string | null }[];
  const tps = env.sqlite
    .prepare(
      `SELECT st.story_id, t.slug FROM story_topics st JOIN topics t ON t.id = st.topic_id WHERE st.story_id IN (${placeholders(ids.length)})`,
    )
    .all(...ids) as { story_id: string; slug: string }[];
  const pop = env.sqlite
    .prepare(`SELECT id, popularity FROM stories WHERE id IN (${placeholders(ids.length)})`)
    .all(...ids) as { id: string; popularity: number }[];
  const popMap = new Map(pop.map((p) => [p.id, p.popularity]));
  const leadSource = new Map<string, string>();
  const srcMap = new Map<string, string[]>();
  const artSource = new Map(srcs.map((s) => [s.id, s.source_id]));
  for (const s of srcs)
    srcMap.set(s.story_id, [...new Set([...(srcMap.get(s.story_id) ?? []), s.source_id])]);
  const topicMap = new Map<string, string[]>();
  for (const t of tps) topicMap.set(t.story_id, [...(topicMap.get(t.story_id) ?? []), t.slug]);
  // followed authors ride the topic channel as `author:<key>` pseudo-topics
  for (const a of srcs)
    if (a.author_key)
      topicMap.set(a.story_id, [...(topicMap.get(a.story_id) ?? []), `author:${a.author_key}`]);
  const cands: ForYouCandidate[] = rows.map((r) => {
    leadSource.set(
      r.id,
      (r.lead_article_id ? artSource.get(r.lead_article_id) : undefined) ?? srcMap.get(r.id)?.[0] ?? "",
    );
    return {
      id: r.id,
      category: r.category,
      region: r.region,
      heat: r.heat,
      popularity: popMap.get(r.id) ?? 0,
      lastAt: Date.parse(r.last_published_at),
      sourceIds: srcMap.get(r.id) ?? [],
      leadSourceId: leadSource.get(r.id) ?? "",
      topics: topicMap.get(r.id) ?? [],
      districts: r.districts ? (JSON.parse(r.districts) as string[]) : [],
    };
  });
  const ranked = rankForYou(cands, profile, { now: env.now, limit: 100 });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const slice: typeof ranked = [];
  let consumed = offset;
  for (const r of ranked.slice(offset)) {
    consumed++;
    const row = byId.get(r.id);
    if (row && seen.accept(row)) slice.push(r);
    if (slice.length >= page.limit) break;
  }
  const reasons = new Map<string, StoryCard["reason"]>();
  for (const r of slice) {
    const k = r.reason.kind;
    const label =
      k === "follow-source"
        ? env.t("feed.reason.followSource", {
            name: env.sqlite
              .prepare("SELECT name FROM sources WHERE id = ?")
              .pluck()
              .get(r.reason.ref) as string,
          })
        : k === "follow-topic"
          ? env.t("feed.reason.followTopic", { name: reasonTopicName(env, r.reason.ref ?? "") })
          : k === "follow-category" || k === "affinity"
            ? env.t(k === "affinity" ? "feed.reason.affinity" : "feed.reason.followCategory", {
                name: categoryName(env, r.reason.ref ?? ""),
              })
            : k === "follow-district"
              ? env.t("feed.reason.followDistrict", { name: districtName(env, r.reason.ref ?? "") })
              : k === "popular"
                ? env.t("feed.reason.popular")
                : env.t("feed.reason.latest");
    reasons.set(r.id, { kind: k, label, ref: r.reason.ref });
  }
  return {
    rows: slice.map((r) => byId.get(r.id) as StoryRow),
    nextCursor:
      consumed < ranked.length && seen.size < 280 ? encodeCursor({ o: consumed, k: seen.snapshot() }) : null,
    reasons,
  };
}
