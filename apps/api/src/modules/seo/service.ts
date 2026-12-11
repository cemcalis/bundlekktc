import {
  type CategorySlug,
  effectiveSourcePolicy,
  type IndexationDecision,
  type Locale,
  type SeoBlock,
  type SourceConfig,
} from "@ada/shared";
import type { ModuleDeps } from "../images/deps";
import { publicImageBaseUrl } from "../images/service";
import { imageSecretOf, variantUrl } from "../images/sign";
import { type ArticleRow, evaluateIndexability, type StoryRow } from "./policy";
import { buildSeoBlock } from "./seo-block";
import { cutOnWord, laterIso } from "./text";

export {
  buildAtom,
  buildJsonFeed,
  buildRss,
  feedItems,
  feedMetaFor,
  parseFeedFile,
  parseFeedScope,
} from "./feeds";
export { indexNowBatch, indexNowStatus, isValidIndexNowKey, pingIndexNow } from "./indexnow";
export {
  type ArticleRow,
  canonicalizeUrl,
  evaluateIndexability,
  fullSweepIndexability,
  indexabilityOf,
  isUrlIndexable,
  loadIndexationPolicy,
  loadIndexFacts,
  refreshIndexability,
  type StoryRow,
  sweepIndexability,
} from "./policy";
export { robotsData } from "./robots";
export { buildSeoBlock, categoryLabel, localePath } from "./seo-block";
export {
  buildNewsSitemapXml,
  buildSitemapIndexXml,
  buildSitemapXml,
  dayRange,
  parseSitemapFile,
  sitemapDay,
  sitemapIndex,
  validateSitemapEntries,
  xmlEscape,
} from "./sitemap";
export {
  assignSlug,
  type CanonicalDecision,
  decideCanonical,
  SLUG_FALLBACK,
  slugFor,
  uniqueShortId,
} from "./slug";
export { cutOnWord, fitDescription, fitTitle } from "./text";

function toCamel(o: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  for (const k of ["electionPolitical", "indexable", "aiBlocked", "isBreaking", "isFeatured", "viewCount"]) {
    if (k in out && k !== "viewCount") out[k] = out[k] === 1 || out[k] === true;
  }
  return out;
}
export function getArticleByShortId(deps: Pick<ModuleDeps, "db">, shortId: string): ArticleRow | null {
  const r = deps.db.sqlite.prepare("SELECT * FROM articles WHERE short_id = ?").get(shortId) as
    | Record<string, unknown>
    | undefined;
  return r ? (toCamel(r) as unknown as ArticleRow) : null;
}
export function getStoryByShortId(deps: Pick<ModuleDeps, "db">, shortId: string): StoryRow | null {
  const r = deps.db.sqlite.prepare("SELECT * FROM stories WHERE short_id = ?").get(shortId) as
    | Record<string, unknown>
    | undefined;
  return r ? (toCamel(r) as unknown as StoryRow) : null;
}

const aiText = (deps: ModuleDeps, kind: "article" | "story", id: string, what: string): string | null =>
  (
    deps.db.sqlite
      .prepare(
        "SELECT output_text FROM ai_outputs WHERE subject_kind = ? AND subject_id = ? AND status = 'ok' AND kind = ? ORDER BY created_at DESC LIMIT 1",
      )
      .get(kind, id, what) as { output_text: string | null } | undefined
  )?.output_text ?? null;

function heroUrl(deps: ModuleDeps, articleId: string | null): string | null {
  if (!articleId) return null;
  const r = deps.db.sqlite
    .prepare(
      "SELECT id FROM article_images WHERE article_id = ? AND allowed = 1 AND purged_at IS NULL AND original_url LIKE 'http%' ORDER BY is_primary DESC, COALESCE(width,0) DESC LIMIT 1",
    )
    .get(articleId) as { id: string } | undefined;
  return r ? variantUrl(publicImageBaseUrl(deps), imageSecretOf(deps.config), r.id, 1200, "webp") : null;
}

export interface SeoBlockResult {
  decision: IndexationDecision;
  block: SeoBlock | null;
}
/** Load a stored article/story and build its SEO block (null block for gone / unknown subjects). */
export function seoBlockFor(
  deps: ModuleDeps,
  kind: "article" | "story",
  shortId: string,
  locale: Locale = "tr",
): SeoBlockResult | null {
  const ctx = { base: deps.config.ADA_PUBLIC_URL, locale };
  if (kind === "article") {
    const a = getArticleByShortId(deps, shortId);
    if (!a) return null;
    const decision = evaluateIndexability(deps, a);
    if (decision.status === 410) return { decision, block: null };
    const src = deps.db.sqlite.prepare("SELECT name, config FROM sources WHERE id = ?").get(a.sourceId) as
      | { name: string; config: string }
      | undefined;
    let excerptOk = false;
    try {
      excerptOk = !!src && effectiveSourcePolicy(JSON.parse(src.config) as SourceConfig).excerptAllowed;
    } catch {
      /* conservative */
    }
    const story = a.storyId
      ? (deps.db.sqlite.prepare("SELECT short_id, slug, state FROM stories WHERE id = ?").get(a.storyId) as
          | { short_id: string; slug: string; state: string }
          | undefined)
      : undefined;
    return {
      decision,
      block: buildSeoBlock(
        {
          kind: "article",
          shortId: a.shortId,
          slug: a.slug,
          category: a.category as CategorySlug,
          headline: aiText(deps, "article", a.id, "headline") ?? a.title,
          summary: aiText(deps, "article", a.id, "summary"),
          excerpt: excerptOk ? a.excerpt : "",
          publishedAt: a.publishedAt,
          modifiedAt: a.modifiedAt && a.modifiedAt > a.updatedAt ? a.modifiedAt : a.updatedAt,
          lang: a.lang,
          source: { name: src?.name ?? "", url: a.url },
          imageUrl: heroUrl(deps, a.id),
          story: story && story.state === "visible" ? { shortId: story.short_id, slug: story.slug } : null,
          decision,
        },
        ctx,
      ),
    };
  }
  const s = getStoryByShortId(deps, shortId);
  if (!s) return null;
  const decision = evaluateIndexability(deps, s);
  if (decision.status === 410) return { decision, block: null };
  const arts = deps.db.sqlite
    .prepare(
      "SELECT a.url, a.title, so.name FROM story_articles sa JOIN articles a ON a.id = sa.article_id JOIN sources so ON so.id = a.source_id WHERE sa.story_id = ? AND a.state = 'visible' ORDER BY a.published_at LIMIT 12",
    )
    .all(s.id) as Array<{ url: string; title: string; name: string }>;
  return {
    decision,
    block: buildSeoBlock(
      {
        kind: "story",
        shortId: s.shortId,
        slug: s.slug,
        category: s.category as CategorySlug,
        headline: s.neutralTitle ?? s.originalTitle,
        summary: aiText(deps, "story", s.id, "summary"),
        publishedAt: s.firstPublishedAt,
        modifiedAt: laterIso(s.updatedAt, s.lastPublishedAt),
        sources: arts.map((x) => ({ url: x.url, name: x.name, title: cutOnWord(x.title, 110) })),
        imageUrl: heroUrl(deps, s.leadArticleId),
        decision,
      },
      ctx,
    ),
  };
}
