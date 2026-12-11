import {
  type ArticleCard,
  articlePath,
  type Headline,
  type ImageRef,
  isCategorySlug,
  type SourceRef,
  type StoryCard,
  storyPath,
  type TopicRef,
  topicPath,
} from "@ada/shared";
import type { AdaDb } from "../../db";
import { signImageUrl } from "../../lib/image-sign";
import { systemClock } from "../../lib/time";
import { type ModuleDeps, silentLog } from "../images/deps";
import { heroRejectReason, loadGenericUrls } from "../images/quality";
import { imageRefFor } from "../images/service";
import { type FeedEnv, imageSecret } from "./ctx";
import { type HeadlineMember, pickDisplayTitle } from "./headline";
import { buildTeaser } from "./teaser";

const BREAKING_MAX_AGE_MS = 12 * 3_600_000;

/** SQL fragment helpers ---------------------------------------------------------------------------------------- */
export const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(",");

export interface StoryRow {
  id: string;
  short_id: string;
  slug: string;
  category: string;
  region: string;
  lead_article_id: string | null;
  first_article_id: string | null;
  original_title: string;
  neutral_title: string | null;
  article_count: number;
  source_count: number;
  first_published_at: string;
  last_published_at: string;
  heat: number;
  is_breaking: number;
  breaking_at: string | null;
  is_featured: number;
  sensitive_class: string | null;
  election_political: number;
  ai_blocked: number;
  districts: string | null;
  indexable: number;
  state: string;
}

export interface ArticleRow {
  id: string;
  short_id: string;
  slug: string;
  source_id: string;
  url: string;
  category: string;
  region: string;
  lang: string;
  title: string;
  excerpt: string;
  author: string | null;
  published_at: string;
  modified_at: string | null;
  updated_at: string;
  story_id: string | null;
  state: string;
  sensitive_class: string | null;
  election_political: number;
  indexable: number;
}

export interface SourceRow {
  id: string;
  name: string;
  short_name: string;
  region: string;
  country: string;
  lang: string;
  kind: string;
  homepage: string;
  logo_url: string | null;
  weight: number;
  default_category: string;
  reuse: string;
  image_proxy: number;
  config: string;
  last_item_at: string | null;
  status: string;
}

interface ImageRow {
  article_id: string;
  original_url: string;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
  dominant_color: string | null;
  credit: string | null;
  alt: string | null;
}

export const STORY_COLS = `s.id, s.short_id, s.slug, s.category, s.region, s.lead_article_id, s.first_article_id, s.original_title,
  s.neutral_title, s.article_count, s.source_count, s.first_published_at, s.last_published_at, s.heat, s.is_breaking,
  s.breaking_at, s.is_featured, s.sensitive_class, s.election_political, s.ai_blocked, s.districts, s.indexable, s.state`;

export const ARTICLE_COLS = `a.id, a.short_id, a.slug, a.source_id, a.url, a.category, a.region, a.lang, a.title, a.excerpt, a.author,
  a.published_at, a.modified_at, a.updated_at, a.story_id, a.state, a.sensitive_class, a.election_political, a.indexable`;

export const SOURCE_COLS = `id, name, short_name, region, country, lang, kind, homepage, logo_url, weight, default_category, reuse,
  image_proxy, config, last_item_at, status`;

/** Excerpt text we may show: link-only / forbidden sources show headline and link only. */
export function allowedExcerpt(source: Pick<SourceRow, "reuse">, excerpt: string): string {
  return source.reuse === "link-only" || source.reuse === "forbidden" ? "" : excerpt;
}

export function truncateWords(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-–]+$/u, "")}…`;
}

export function firstSentence(text: string, max = 180): string {
  const m = /^(.{20,}?[.!?])(\s|$)/u.exec(text.trim());
  return truncateWords(m?.[1] ?? text, max);
}

/** Deterministic gradient placeholder for demo images: `gradient:<hueA>:<hueB>` (no hex colors). */
function gradientDataUri(spec: string, w: number, h: number): string {
  const [, a = "210", b = "260"] = spec.split(":");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${Number(a) || 210} 62% 46%)"/><stop offset="1" stop-color="hsl(${Number(b) || 260} 58% 30%)"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`; // ada-allow-color
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const isSensitiveClass = (c: string | null) =>
  c !== null && ["graphic", "sexual", "minor", "self-harm", "disaster"].includes(c);

function imageDeps(env: FeedEnv): ModuleDeps {
  return { db: { sqlite: env.sqlite } as AdaDb, config: env.config, clock: systemClock, log: silentLog };
}

export function toImageRef(
  env: FeedEnv,
  img: ImageRow,
  fallbackAlt: string,
  sensitive: string | null,
): ImageRef {
  const width = img.width && img.width > 0 ? img.width : 1280;
  const height = img.height && img.height > 0 ? img.height : 720;
  if (!img.original_url.startsWith("gradient:")) {
    // images module is the single source of truth: signed variant URLs + runtime servability gates.
    const ref = imageRefFor(imageDeps(env), img.article_id, fallbackAlt, { originalUrl: img.original_url });
    if (ref) return { ...ref, sensitive: ref.sensitive || isSensitiveClass(sensitive) };
  }
  let src: string;
  let srcset: string | null = null;
  if (img.original_url.startsWith("gradient:")) {
    src = gradientDataUri(img.original_url, width, height);
  } else {
    const base = `${env.config.ADA_API_URL.replace(/\/$/, "")}/v1/img`;
    const secret = imageSecret(env.config);
    const widths = [320, 640, 960].filter((w) => w <= width);
    src = signImageUrl(img.original_url, { secret, basePath: base, width: Math.min(960, width) });
    if (widths.length > 1)
      srcset = widths
        .map((w) => `${signImageUrl(img.original_url, { secret, basePath: base, width: w })} ${w}w`)
        .join(", ");
  }
  return {
    src,
    srcset,
    width,
    height,
    thumbhash: img.thumbhash,
    dominantColor: img.dominant_color,
    alt: img.alt || fallbackAlt,
    credit: img.credit,
    sensitive:
      sensitive !== null && ["graphic", "sexual", "minor", "self-harm", "disaster"].includes(sensitive),
  };
}

export function toSourceRef(
  env: FeedEnv,
  s: Pick<SourceRow, "id" | "name" | "short_name" | "logo_url" | "kind" | "image_proxy">,
): SourceRef {
  let logoUrl: string | null = null;
  if (s.logo_url && s.image_proxy === 1) {
    logoUrl = s.logo_url.startsWith("http")
      ? signImageUrl(s.logo_url, {
          secret: imageSecret(env.config),
          basePath: `${env.config.ADA_API_URL.replace(/\/$/, "")}/v1/img`,
          width: 96,
        })
      : s.logo_url;
  }
  return { id: s.id, name: s.name, shortName: s.short_name, logoUrl, kind: s.kind };
}

const NO_AI_CLASSES = new Set([
  "graphic",
  "sexual",
  "minor",
  "self-harm",
  "obituary",
  "crime-private",
  "identity",
  "health",
]);

/** AI text may be shown for this story at all (policy gates, CONTENT-POLICY §5, §6, §9). */
export function aiAllowed(
  env: FeedEnv,
  s: Pick<StoryRow, "ai_blocked" | "sensitive_class" | "election_political">,
): { ok: boolean; reason: string | null } {
  if (s.ai_blocked === 1) return { ok: false, reason: "gate" };
  if (env.config.ADA_ELECTION_MODE && s.election_political === 1) return { ok: false, reason: "election" };
  if (s.sensitive_class && NO_AI_CLASSES.has(s.sensitive_class)) return { ok: false, reason: "sensitive" };
  return { ok: true, reason: null };
}

export function breakingNow(env: FeedEnv, s: Pick<StoryRow, "is_breaking" | "breaking_at">): boolean {
  return (
    s.is_breaking === 1 &&
    s.breaking_at !== null &&
    env.now - Date.parse(s.breaking_at) <= BREAKING_MAX_AGE_MS
  );
}

export function headlineOf(
  env: FeedEnv,
  s: Pick<
    StoryRow,
    "original_title" | "neutral_title" | "ai_blocked" | "sensitive_class" | "election_political"
  >,
): Headline {
  const ai = aiAllowed(env, s).ok && s.neutral_title ? s.neutral_title : null;
  return { text: ai ?? s.original_title, original: s.original_title, isAi: ai !== null };
}

/** Card/story headline: the gate-passed AI headline, else the freshest well-written title in the reader's language. */
export function headlineFor(
  env: FeedEnv,
  s: Parameters<typeof headlineOf>[1] & { last_published_at: string },
  lead: Pick<ArticleRow, "lang" | "published_at"> | undefined,
  members: HeadlineMember[] | undefined,
): Headline {
  const base = headlineOf(env, s);
  if (base.isAi) return base;
  const text = pickDisplayTitle({
    leadTitle: s.original_title,
    leadLang: lead?.lang ?? null,
    leadPublishedAt: lead?.published_at ?? null,
    lastPublishedAt: s.last_published_at,
    locale: env.locale,
    members: members ?? [],
  });
  return { text, original: text, isAi: false };
}

const inList = (ids: string[]) => placeholders(ids.length);

export interface CardOptions {
  /** per story id: why it is in the feed (label must be true) */
  reasons?: Map<string, StoryCard["reason"]>;
}

/** Build StoryCards for already-selected story rows in 6 batched queries; keeps the input order. */
export function buildStoryCards(env: FeedEnv, rows: StoryRow[], opts: CardOptions = {}): StoryCard[] {
  if (rows.length === 0) return [];
  const { sqlite } = env;
  const ids = rows.map((r) => r.id);
  const leadIds = rows.map((r) => r.lead_article_id).filter((x): x is string => !!x);

  const leads = new Map<string, ArticleRow & { source_reuse: string }>();
  if (leadIds.length > 0) {
    for (const r of sqlite
      .prepare(
        `SELECT ${ARTICLE_COLS}, s.reuse AS source_reuse FROM articles a JOIN sources s ON s.id = a.source_id WHERE a.id IN (${inList(leadIds)})`,
      )
      .all(...leadIds) as (ArticleRow & { source_reuse: string })[])
      leads.set(r.id, r);
  }

  // Hero photo: every candidate of the story in preference order, first one that passes the quality gate
  // (never a logo, crest, placeholder or chart; see images/quality.ts). No candidate -> the typographic card.
  const generic = loadGenericUrls(sqlite, env.now);
  const images = new Map<string, ImageRow>();
  for (const r of sqlite
    .prepare(
      `SELECT sa.story_id, i.article_id, i.original_url, i.width, i.height, i.thumbhash, i.dominant_color, i.credit, i.alt, st.lead_article_id AS lead
       FROM story_articles sa JOIN stories st ON st.id = sa.story_id
       JOIN article_images i ON i.article_id = sa.article_id AND i.allowed = 1 AND i.purged_at IS NULL
       WHERE sa.story_id IN (${inList(ids)})
       ORDER BY (i.article_id = st.lead_article_id) DESC, i.is_primary DESC, COALESCE(i.width, 0) DESC, i.created_at ASC`,
    )
    .all(...ids) as (ImageRow & { story_id: string })[])
    if (!images.has(r.story_id) && heroRejectReason(r, generic) === null) images.set(r.story_id, r);

  const membersByStory = new Map<string, HeadlineMember[]>();
  const multi = rows.filter((r) => r.article_count > 1).map((r) => r.id);
  if (multi.length > 0) {
    for (const r of sqlite
      .prepare(
        `SELECT sa.story_id, a.title, a.lang, a.published_at, s.weight FROM story_articles sa
         JOIN articles a ON a.id = sa.article_id AND a.state = 'visible' JOIN sources s ON s.id = a.source_id
         WHERE sa.story_id IN (${inList(multi)})`,
      )
      .all(...multi) as (HeadlineMember & { story_id: string })[]) {
      const l = membersByStory.get(r.story_id);
      if (l) l.push(r);
      else membersByStory.set(r.story_id, [r]);
    }
  }

  const srcByStory = new Map<string, (SourceRow & { first_at: string })[]>();
  for (const r of sqlite
    .prepare(
      `SELECT sa.story_id, s.id, s.name, s.short_name, s.region, s.country, s.lang, s.kind, s.homepage, s.logo_url, s.weight,
              s.default_category, s.reuse, s.image_proxy, s.config, s.last_item_at, s.status, MIN(a.published_at) AS first_at
       FROM story_articles sa JOIN articles a ON a.id = sa.article_id AND a.state = 'visible' JOIN sources s ON s.id = a.source_id
       WHERE sa.story_id IN (${inList(ids)}) GROUP BY sa.story_id, s.id ORDER BY first_at ASC, s.id ASC`,
    )
    .all(...ids) as (SourceRow & { first_at: string; story_id: string })[]) {
    const l = srcByStory.get(r.story_id);
    if (l) l.push(r);
    else srcByStory.set(r.story_id, [r]);
  }

  const topicsByStory = new Map<string, TopicRef[]>();
  for (const r of sqlite
    .prepare(
      `SELECT st.story_id, t.slug, t.kind, t.name_tr, t.name_en FROM story_topics st JOIN topics t ON t.id = st.topic_id
       WHERE st.story_id IN (${inList(ids)}) ORDER BY st.score DESC, t.kind ASC, t.slug ASC`,
    )
    .all(...ids) as {
    story_id: string;
    slug: string;
    kind: TopicRef["kind"];
    name_tr: string;
    name_en: string;
  }[]) {
    const l = topicsByStory.get(r.story_id) ?? [];
    if (l.length < 4) {
      l.push({
        slug: r.slug,
        kind: r.kind,
        name: env.locale === "tr" ? r.name_tr : r.name_en,
        path: topicPath(r.slug),
      });
      topicsByStory.set(r.story_id, l);
    }
  }

  const summaries = new Map<string, string>();
  for (const r of sqlite
    .prepare(
      `SELECT subject_id, output_text FROM ai_outputs WHERE kind = 'summary' AND subject_kind = 'story' AND status = 'ok'
       AND subject_id IN (${inList(ids)}) ORDER BY created_at ASC`,
    )
    .all(...ids) as { subject_id: string; output_text: string | null }[])
    if (r.output_text) summaries.set(r.subject_id, r.output_text);

  return rows.map((s) => {
    const lead = s.lead_article_id ? leads.get(s.lead_article_id) : undefined;
    const srcs = srcByStory.get(s.id) ?? [];
    const leadSrc = srcs.find((x) => lead && x.id === lead.source_id);
    const chips = [...(leadSrc ? [leadSrc] : []), ...srcs.filter((x) => x !== leadSrc)].slice(0, 3);
    const ai = aiAllowed(env, s);
    const summary = ai.ok ? summaries.get(s.id) : undefined;
    const img = images.get(s.id);
    const first = srcs[0];
    const second = srcs[1];
    const confirmedFirst =
      first && second && Date.parse(second.first_at) - Date.parse(first.first_at) >= 120_000;
    const breaking = breakingNow(env, s);
    const sens = s.sensitive_class;
    const electionOn = env.config.ADA_ELECTION_MODE && s.election_political === 1;
    const headline = headlineFor(env, s, lead, membersByStory.get(s.id));
    const teaserSrc = buildTeaser({
      summary,
      excerpt: lead ? allowedExcerpt({ reuse: lead.source_reuse }, lead.excerpt) : "",
      headline: headline.text,
      locale: env.locale,
      sourceNames: srcs.flatMap((x) => [x.name, x.short_name]),
    });
    const chipRefs = (chips.length > 0 ? chips : first ? [first] : []).map((c) => toSourceRef(env, c));
    const fallbackSrc = chipRefs[0] ?? {
      id: "unknown",
      name: "?",
      shortName: "?",
      logoUrl: null,
      kind: "portal",
    };
    const cat = isCategorySlug(s.category) ? s.category : "gundem";
    return {
      id: s.id,
      shortId: s.short_id,
      slug: s.slug,
      path: storyPath(s.slug, s.short_id),
      category: cat,
      region: s.region as StoryCard["region"],
      headline,
      teaser: teaserSrc,
      image: img ? toImageRef(env, img, s.original_title, sens) : null,
      sourceCount: Math.max(1, s.source_count),
      articleCount: Math.max(1, s.article_count),
      sources: chipRefs.length > 0 ? chipRefs : [fallbackSrc],
      firstReporter: confirmedFirst && first ? toSourceRef(env, first) : null,
      firstPublishedAt: s.first_published_at,
      updatedAt: s.last_published_at,
      districts: s.districts ? (JSON.parse(s.districts) as string[]) : [],
      topics: topicsByStory.get(s.id) ?? [],
      leadArticlePath: lead
        ? articlePath(isCategorySlug(lead.category) ? lead.category : "gundem", lead.slug, lead.short_id)
        : storyPath(s.slug, s.short_id),
      heat: Math.max(0, Math.min(100, s.heat)),
      flags: {
        breaking,
        featured: s.is_featured === 1,
        updated:
          s.article_count > 1 &&
          env.now - Date.parse(s.last_published_at) < 6 * 3_600_000 &&
          Date.parse(s.last_published_at) - Date.parse(s.first_published_at) > 30 * 60_000,
        sensitive: (sens as StoryCard["flags"]["sensitive"]) ?? null,
        hasAiSummary: Boolean(summary),
        election: electionOn,
      },
      reason: opts.reasons?.get(s.id) ?? null,
    } satisfies StoryCard;
  });
}

export interface ArticleListRow extends ArticleRow {
  src_id: string;
  src_name: string;
  src_short_name: string;
  src_logo: string | null;
  src_kind: string;
  src_proxy: number;
  src_reuse: string;
}

export const ARTICLE_LIST_SQL = `SELECT ${ARTICLE_COLS}, s.id AS src_id, s.name AS src_name, s.short_name AS src_short_name,
  s.logo_url AS src_logo, s.kind AS src_kind, s.image_proxy AS src_proxy, s.reuse AS src_reuse
  FROM articles a JOIN sources s ON s.id = a.source_id`;

/** Build ArticleCards (listings: archive, source hub, search, related). Keeps the input order. */
export function buildArticleCards(env: FeedEnv, rows: ArticleListRow[]): ArticleCard[] {
  if (rows.length === 0) return [];
  const { sqlite } = env;
  const ids = rows.map((r) => r.id);
  const generic = loadGenericUrls(sqlite, env.now);
  const imgs = new Map<string, ImageRow>();
  for (const r of sqlite
    .prepare(
      `SELECT article_id, original_url, width, height, thumbhash, dominant_color, credit, alt FROM article_images
       WHERE article_id IN (${inList(ids)}) AND allowed = 1 AND purged_at IS NULL ORDER BY is_primary DESC, created_at ASC`,
    )
    .all(...ids) as ImageRow[])
    if (!imgs.has(r.article_id) && heroRejectReason(r, generic) === null) imgs.set(r.article_id, r);
  const storyIds = [...new Set(rows.map((r) => r.story_id).filter((x): x is string => !!x))];
  const stories = new Map<string, StoryRow>();
  if (storyIds.length > 0) {
    for (const s of sqlite
      .prepare(
        `SELECT ${STORY_COLS} FROM stories s WHERE s.id IN (${inList(storyIds)}) AND s.state = 'visible'`,
      )
      .all(...storyIds) as StoryRow[])
      stories.set(s.id, s);
  }
  return rows.map((a) => {
    const img = imgs.get(a.id);
    const st = a.story_id ? stories.get(a.story_id) : undefined;
    const cat = isCategorySlug(a.category) ? a.category : "gundem";
    return {
      id: a.id,
      shortId: a.short_id,
      slug: a.slug,
      path: articlePath(cat, a.slug, a.short_id),
      category: cat,
      region: a.region as ArticleCard["region"],
      source: toSourceRef(env, {
        id: a.src_id,
        name: a.src_name,
        short_name: a.src_short_name,
        logo_url: a.src_logo,
        kind: a.src_kind,
        image_proxy: a.src_proxy,
      }),
      headline: { text: a.title, original: a.title, isAi: false },
      excerpt: truncateWords(allowedExcerpt({ reuse: a.src_reuse }, a.excerpt), 300),
      image: img ? toImageRef(env, img, a.title, a.sensitive_class) : null,
      publishedAt: a.published_at,
      sensitive: (a.sensitive_class as ArticleCard["sensitive"]) ?? null,
      story: st
        ? {
            shortId: st.short_id,
            slug: st.slug,
            path: storyPath(st.slug, st.short_id),
            headline: headlineOf(env, st).text,
            sourceCount: Math.max(1, st.source_count),
          }
        : null,
    } satisfies ArticleCard;
  });
}

export const SOURCE_SELECT = `SELECT ${SOURCE_COLS}, (SELECT count(*) FROM articles a WHERE a.source_id = sources.id AND a.state = 'visible' AND a.published_at >= ?) AS n7 FROM sources`;
export const since7 = (e: FeedEnv) => new Date(e.now - 7 * 86_400_000).toISOString();

/** Contract PublicSource from a `SOURCE_SELECT` row. */
export function publicSource(e: FeedEnv, s: SourceRow & { n7: number }) {
  const cfg = JSON.parse(s.config || "{}") as {
    social?: { instagram?: string | null; facebook?: string | null; x?: string | null };
  };
  return {
    id: s.id,
    name: s.name,
    shortName: s.short_name,
    region: s.region,
    country: s.country,
    lang: s.lang,
    kind: s.kind,
    homepage: s.homepage,
    logoUrl: toSourceRef(e, {
      id: s.id,
      name: s.name,
      short_name: s.short_name,
      logo_url: s.logo_url,
      kind: s.kind,
      image_proxy: s.image_proxy,
    }).logoUrl,
    defaultCategory: s.default_category,
    weight: s.weight,
    social: {
      instagram: cfg.social?.instagram ?? null,
      facebook: cfg.social?.facebook ?? null,
      x: cfg.social?.x ?? null,
    },
    linkOnly: s.reuse === "link-only" || s.reuse === "forbidden",
    lastItemAt: s.last_item_at,
    articleCount7d: s.n7,
  };
}
