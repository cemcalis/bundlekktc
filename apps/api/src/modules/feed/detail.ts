import {
  type AiText,
  type ArticleCard,
  type ArticleDetail,
  articlePath,
  brand,
  CATEGORY_BY_SLUG,
  isCategorySlug,
  type KeyPoint,
  type Outbound,
  parseSlugId,
  type SeoMeta,
  type StoryCard,
  type StoryDetail,
  storyPath,
  topicPath,
  UTM,
} from "@ada/shared";
import { authorKeyOf } from "../../db/extras";
import { getAuthor } from "../engage/authors";
import { electionBannerOf, type FeedEnv } from "./ctx";
import {
  ARTICLE_LIST_SQL,
  type ArticleListRow,
  type ArticleRow,
  aiAllowed,
  allowedExcerpt,
  buildArticleCards,
  buildStoryCards,
  placeholders,
  STORY_COLS,
  type StoryRow,
  toSourceRef,
  truncateWords,
} from "./mapper";
import { StorySeen } from "./seen";

export type Lookup<T> = { kind: "ok"; row: T } | { kind: "gone" } | { kind: "missing" };

/** `ref` = ULID id, 8-char shortId, or `{slug}-{shortId}`. */
export function parseRef(ref: string): { id?: string; shortId?: string } | null {
  if (/^[0-9A-Za-z]{26}$/.test(ref)) return { id: ref };
  const p = parseSlugId(ref);
  return p ? { shortId: p.shortId } : null;
}

export function findStory(env: FeedEnv, ref: string): Lookup<StoryRow> {
  const p = parseRef(ref);
  if (!p) return { kind: "missing" };
  let row = env.sqlite
    .prepare(`SELECT ${STORY_COLS} FROM stories s WHERE ${p.id ? "s.id" : "s.short_id"} = ?`)
    .get(p.id ?? p.shortId) as StoryRow | undefined;
  for (let hop = 0; row && row.state === "merged" && hop < 3; hop++) {
    const to = env.sqlite.prepare("SELECT merged_into FROM stories WHERE id = ?").get(row.id) as {
      merged_into: string | null;
    };
    row = to.merged_into
      ? (env.sqlite.prepare(`SELECT ${STORY_COLS} FROM stories s WHERE s.id = ?`).get(to.merged_into) as
          | StoryRow
          | undefined)
      : undefined;
  }
  if (!row) return { kind: "missing" };
  if (row.state === "taken_down") return { kind: "gone" };
  return row.state === "visible" ? { kind: "ok", row } : { kind: "missing" };
}

const ARTICLE_ROW_SQL = `${ARTICLE_LIST_SQL}`;
export function findArticle(env: FeedEnv, ref: string): Lookup<ArticleListRow> {
  const p = parseRef(ref);
  if (!p) return { kind: "missing" };
  const row = env.sqlite
    .prepare(`${ARTICLE_ROW_SQL} WHERE ${p.id ? "a.id" : "a.short_id"} = ?`)
    .get(p.id ?? p.shortId) as ArticleListRow | undefined;
  if (!row) return { kind: "missing" };
  if (row.state === "taken_down") return { kind: "gone" };
  return row.state === "visible" ? { kind: "ok", row } : { kind: "missing" };
}

export function outboundOf(env: FeedEnv, url: string): Outbound {
  let cta = url;
  let domain = "";
  try {
    const u = new URL(url);
    domain = u.hostname.replace(/^www\./, "");
    for (const [k, v] of Object.entries(UTM)) if (!u.searchParams.has(k)) u.searchParams.set(k, v);
    cta = u.toString();
  } catch {
    // keep the raw value; ingest validates URLs
  }
  return { url, ctaUrl: cta, domain, rel: env.config.ADA_OUTBOUND_REL };
}

export function seoFor(
  env: FeedEnv,
  o: { title: string; description: string; path: string; indexable: boolean; ogImage?: string | null },
): SeoMeta {
  return {
    title: `${truncateWords(o.title, 90)} | ${brand.name}`,
    description: truncateWords(o.description || o.title, 160),
    canonical: `${env.config.ADA_PUBLIC_URL.replace(/\/$/, "")}${o.path}`,
    robots: o.indexable ? "index,follow,max-image-preview:large,max-snippet:-1" : "noindex,follow",
    indexable: o.indexable,
    ogImage: o.ogImage ?? null,
    hreflang: [],
  };
}

const categoryLabel = (env: FeedEnv, slug: string) => {
  const c = isCategorySlug(slug) ? CATEGORY_BY_SLUG[slug] : undefined;
  return c ? (env.locale === "tr" ? c.tr : c.en) : slug;
};

interface AiRow {
  kind: string;
  output_text: string | null;
  output_json: string | null;
  created_at: string;
}
/** Latest `ok` output per kind for a subject. */
function aiOutputs(env: FeedEnv, subjectKind: "story" | "article", id: string): Map<string, AiRow> {
  const m = new Map<string, AiRow>();
  for (const r of env.sqlite
    .prepare(
      `SELECT kind, output_text, output_json, created_at FROM ai_outputs WHERE subject_kind = ? AND subject_id = ? AND status = 'ok' ORDER BY created_at ASC`,
    )
    .all(subjectKind, id) as AiRow[])
    m.set(r.kind, r);
  return m;
}

function aiText(
  env: FeedEnv,
  row: AiRow | undefined,
  labelKey: "ai.summaryLabel" | "ai.whyItMatters",
): AiText | null {
  if (!row?.output_text) return null;
  return {
    state: "ok",
    text: row.output_text,
    label: env.t(labelKey),
    generatedAt: row.created_at,
    reason: null,
  };
}

function parseKeyPoints(row: AiRow | undefined, validIds: Set<string>): KeyPoint[] {
  if (!row?.output_json) return [];
  try {
    const arr = JSON.parse(row.output_json) as { text?: unknown; evidence?: unknown }[];
    return arr
      .filter(
        (k): k is { text: string; evidence: string[] } =>
          typeof k.text === "string" && Array.isArray(k.evidence),
      )
      .map((k) => ({
        text: k.text,
        evidence: k.evidence.filter((e) => typeof e === "string" && validIds.has(e)),
      }))
      .filter((k) => k.evidence.length > 0)
      .slice(0, 5);
  } catch {
    return [];
  }
}

const paragraphs = (t: string | null | undefined) =>
  t
    ? t
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

function extractiveSummary(env: FeedEnv, excerpt: string, reason: string | null): AiText {
  const text = truncateWords(excerpt, 300);
  return text
    ? { state: "extractive", text, label: env.t("story.summaryHeading"), generatedAt: null, reason }
    : {
        state: "refused",
        text: null,
        label: env.t("story.summaryHeading"),
        generatedAt: null,
        reason: "thin",
      };
}

function correctionOf(env: FeedEnv, kind: "story" | "article", id: string) {
  const r = env.sqlite
    .prepare(
      "SELECT what_changed, created_at FROM corrections WHERE subject_kind = ? AND subject_id = ? AND is_public = 1 ORDER BY created_at DESC LIMIT 1",
    )
    .get(kind, id) as { what_changed: string; created_at: string } | undefined;
  return r ? { at: r.created_at, note: r.what_changed } : null;
}

/** Related stories: never the story itself, never the same story twice, never a duplicate of the story being read. */
export function relatedStories(env: FeedEnv, s: StoryRow, limit = 6): StoryRow[] {
  const seen = new StorySeen(env);
  seen.adopt(s);
  return seen.take(relatedCandidates(env, s, limit * 4), limit);
}

function relatedCandidates(env: FeedEnv, s: StoryRow, limit: number): StoryRow[] {
  const since = new Date(env.now - 7 * 86_400_000).toISOString();
  return env.sqlite
    .prepare(
      `SELECT * FROM (
         SELECT ${STORY_COLS},
           (SELECT count(*) FROM story_topics a JOIN story_topics b ON a.topic_id = b.topic_id WHERE a.story_id = s.id AND b.story_id = ?) AS shared
         FROM stories s WHERE s.state = 'visible' AND s.id <> ? AND s.last_published_at >= ? AND s.region = ?
       ) WHERE shared > 0 OR category = ? ORDER BY shared DESC, last_published_at DESC LIMIT ?`,
    )
    .all(s.id, s.id, since, s.region, s.category, limit) as StoryRow[];
}

export function buildStoryDetail(env: FeedEnv, s: StoryRow): StoryDetail {
  const [card] = buildStoryCards(env, [s]) as [StoryCard];
  const members = env.sqlite
    .prepare(
      `${ARTICLE_LIST_SQL} JOIN story_articles sa ON sa.article_id = a.id WHERE sa.story_id = ? AND a.state = 'visible' ORDER BY a.published_at ASC, a.id ASC LIMIT 40`,
    )
    .all(s.id) as ArticleListRow[];
  const cards = buildArticleCards(env, members);
  const ai = aiAllowed(env, s);
  const electionOn = env.config.ADA_ELECTION_MODE && s.election_political === 1;
  const out = aiOutputs(env, "story", s.id);
  const lead = members.find((m) => m.id === s.lead_article_id) ?? members[0];
  const leadExcerpt = lead ? allowedExcerpt({ reuse: lead.src_reuse }, lead.excerpt) : "";

  const summary: AiText =
    (ai.ok ? aiText(env, out.get("summary"), "ai.summaryLabel") : null) ??
    extractiveSummary(env, leadExcerpt, ai.reason);
  const validIds = new Set(members.map((m) => m.short_id));
  const synth = ai.ok ? paragraphs(out.get("synthesis")?.output_text) : [];
  const sourceEntries = cards.map((c, i) => ({
    source: c.source,
    article: c,
    isFirst: i === 0,
    outbound: outboundOf(env, (members[i] as ArticleListRow).url),
  }));
  const seenSources = new Set<string>();
  const comparison = cards
    .filter((c) => {
      if (seenSources.has(c.source.id)) return false;
      seenSources.add(c.source.id);
      return true;
    })
    .map((c) => ({ source: c.source, headline: c.headline.original, path: c.path }));

  return {
    ...card,
    summary,
    whyItMatters: ai.ok ? aiText(env, out.get("why"), "ai.whyItMatters") : null,
    keyPoints: ai.ok ? parseKeyPoints(out.get("keypoints"), validIds) : [],
    synthesis: synth,
    synthesisLabel:
      synth.length > 0
        ? {
            state: "ok",
            text: null,
            label: env.t("ai.summaryLabel"),
            generatedAt: out.get("synthesis")?.created_at ?? null,
            reason: null,
          }
        : null,
    timeline: cards.map((c) => ({
      at: c.publishedAt,
      articleShortId: c.shortId,
      sourceId: c.source.id,
      sourceName: c.source.name,
      headline: c.headline.original,
      path: c.path,
    })),
    sources: sourceEntries.length > 0 ? sourceEntries : [],
    headlineComparison: comparison,
    related: buildStoryCards(env, relatedStories(env, s)),
    breadcrumbs: [
      { name: env.t("tab.akis"), path: "/" },
      { name: categoryLabel(env, s.category), path: `/${s.category}` },
      { name: card.headline.text, path: storyPath(s.slug, s.short_id) },
    ],
    seo: seoFor(env, {
      title: card.headline.text,
      description: summary.text ?? card.teaser,
      path: storyPath(s.slug, s.short_id),
      indexable:
        s.indexable === 1 &&
        !(
          s.sensitive_class &&
          ["graphic", "sexual", "minor", "self-harm", "obituary", "crime-private"].includes(s.sensitive_class)
        ),
      ogImage: card.image?.src ?? null,
    }),
    electionNotice: electionOn ? electionBannerOf(env) : null,
    correction: correctionOf(env, "story", s.id),
  };
}

export function buildArticleDetail(env: FeedEnv, a: ArticleListRow): ArticleDetail {
  const [card] = buildArticleCards(env, [a]) as [ArticleCard];
  const srcAi = env.sqlite.prepare("SELECT ai_processing FROM sources WHERE id = ?").get(a.source_id) as
    | { ai_processing: string }
    | undefined;
  const story = a.story_id
    ? (env.sqlite.prepare(`SELECT ${STORY_COLS} FROM stories s WHERE s.id = ?`).get(a.story_id) as
        | StoryRow
        | undefined)
    : undefined;
  const electionOn = env.config.ADA_ELECTION_MODE && a.election_political === 1;
  const aiOk =
    srcAi?.ai_processing !== "none" &&
    aiAllowed(env, {
      ai_blocked: story?.ai_blocked ?? 0,
      sensitive_class: a.sensitive_class,
      election_political: a.election_political,
    });
  const allowed = typeof aiOk === "object" ? aiOk.ok : aiOk;
  const reason = allowed ? null : electionOn ? "election" : a.sensitive_class ? "sensitive" : "source_policy";
  const out = aiOutputs(env, "article", a.id);
  const excerpt = allowedExcerpt({ reuse: a.src_reuse }, a.excerpt);
  const summary: AiText =
    (allowed ? aiText(env, out.get("summary"), "ai.summaryLabel") : null) ??
    extractiveSummary(env, excerpt, reason);
  const topics = env.sqlite
    .prepare(
      `SELECT t.slug, t.kind, t.name_tr, t.name_en FROM article_topics at JOIN topics t ON t.id = at.topic_id WHERE at.article_id = ? ORDER BY at.score DESC LIMIT 6`,
    )
    .all(a.id) as {
    slug: string;
    kind: "place" | "theme" | "org" | "person";
    name_tr: string;
    name_en: string;
  }[];
  const siblings = a.story_id
    ? (env.sqlite
        .prepare(
          `${ARTICLE_LIST_SQL} WHERE a.story_id = ? AND a.id <> ? AND a.state = 'visible' ORDER BY a.published_at DESC LIMIT 6`,
        )
        .all(a.story_id, a.id) as ArticleListRow[])
    : [];
  const need = 6 - siblings.length;
  const more =
    need > 0
      ? (env.sqlite
          .prepare(
            `${ARTICLE_LIST_SQL} WHERE a.state = 'visible' AND a.category = ? AND a.id <> ? AND a.region = ? ${siblings.length ? `AND a.id NOT IN (${placeholders(siblings.length)})` : ""}
             ORDER BY a.published_at DESC LIMIT ?`,
          )
          .all(a.category, a.id, a.region, ...siblings.map((x) => x.id), need) as ArticleListRow[])
      : [];
  const cat = card.category;
  const body = allowed
    ? paragraphs(out.get("article_body")?.output_text ?? out.get("synthesis")?.output_text)
    : [];
  const keyIds = new Set([a.short_id]);
  return {
    ...card,
    updatedAt: a.modified_at ?? a.updated_at,
    author: a.author,
    authorKey:
      a.author && getAuthor(env.sqlite, authorKeyOf(a.author) ?? "")?.key ? authorKeyOf(a.author) : null,
    lang: a.lang,
    districts: story?.districts ? (JSON.parse(story.districts) as string[]) : [],
    topics: topics.map((t) => ({
      slug: t.slug,
      kind: t.kind,
      name: env.locale === "tr" ? t.name_tr : t.name_en,
      path: topicPath(t.slug),
    })),
    summary,
    whyItMatters: allowed ? aiText(env, out.get("why"), "ai.whyItMatters") : null,
    keyPoints: allowed ? parseKeyPoints(out.get("keypoints"), keyIds) : [],
    body,
    outbound: outboundOf(env, a.url),
    related: buildArticleCards(env, [...siblings, ...more]),
    breadcrumbs: [
      { name: env.t("tab.akis"), path: "/" },
      { name: categoryLabel(env, cat), path: `/${cat}` },
      { name: a.title, path: articlePath(cat, a.slug, a.short_id) },
    ],
    seo: seoFor(env, {
      title: a.title,
      description: summary.text ?? excerpt,
      path: articlePath(cat, a.slug, a.short_id),
      indexable: a.indexable === 1,
      ogImage: card.image?.src ?? null,
    }),
    correction: correctionOf(env, "article", a.id),
  };
}

export type { ArticleRow };
export { toSourceRef };
