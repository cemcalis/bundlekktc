import {
  articlePath,
  brand,
  CATEGORY_BY_SLUG,
  type CategorySlug,
  type IndexationDecision,
  isCategorySlug,
  type JsonLdNode,
  type Locale,
  SEO_ROBOTS_INDEX,
  SEO_ROBOTS_NOINDEX,
  type SeoBlock,
  storyPath,
} from "@ada/shared";
import {
  breadcrumbNode,
  itemListNode,
  newsArticleNode,
  OG_DEFAULT_PATH,
  organizationNode,
  siteUrl,
  webSiteNode,
} from "./jsonld";
import { loadIndexationPolicy } from "./policy";
import { brandVarsFor, COMPLETE_LOCALES, loadTemplates } from "./templates";
import { cleanText, cutOnWord, fill, fitDescription, fitTitle } from "./text";

export interface SeoCtx {
  /** ADA_PUBLIC_URL of the web app */
  base: string;
  locale?: Locale;
}
interface Common {
  /** decision from indexabilityOf(); drives robots + canonical */
  decision: IndexationDecision;
  /** locales in which this exact page really exists (translated); default: only ctx.locale */
  locales?: Locale[];
}
export interface ArticleSeoSubject extends Common {
  kind: "article";
  shortId: string;
  slug: string;
  category: CategorySlug;
  headline: string;
  summary?: string | null;
  excerpt?: string | null;
  publishedAt: string;
  modifiedAt?: string | null;
  lang?: string;
  source: { name: string; url: string };
  /** absolute, signed proxy URL of the hero (>= 1200 px wide variant) */
  imageUrl?: string | null;
  story?: { shortId: string; slug: string } | null;
  keywords?: string[];
}
export interface StorySeoSubject extends Common {
  kind: "story";
  shortId: string;
  slug: string;
  category: CategorySlug;
  headline: string;
  summary?: string | null;
  publishedAt: string;
  modifiedAt: string;
  sources: Array<{ name: string; url: string; title?: string }>;
  imageUrl?: string | null;
  keywords?: string[];
}
export interface HubSeoSubject {
  kind: "hub";
  hub: "category" | "topic" | "district" | "source" | "archive" | "rehber";
  /** display name already localized: "Gündem", "Girne", "26 Kasım 2026" */
  name: string;
  /** locale-independent path without query: "/gundem", "/konu/elektrik" */
  path: string;
  /** slug for /og/category/:slug.png */
  ogSlug?: string;
  parent?: { name: string; path: string };
  page?: number;
  items?: Array<{ name: string; path: string }>;
  locales?: Locale[];
}
export interface HomeSeoSubject {
  kind: "home";
  locales?: Locale[];
}
export type SeoSubject = ArticleSeoSubject | StorySeoSubject | HubSeoSubject | HomeSeoSubject;

export const localePath = (locale: Locale, path: string) =>
  locale === "tr" ? path : `/${locale}${path === "/" ? "" : path}`;

const iso = (s: string) => new Date(s).toISOString();
export const categoryLabel = (slug: string, locale: Locale) =>
  isCategorySlug(slug) ? (locale === "en" ? CATEGORY_BY_SLUG[slug].en : CATEGORY_BY_SLUG[slug].tr) : slug;

function hreflangFor(base: string, path: string, locales: Locale[] | undefined, ctxLocale: Locale) {
  const ls = [...new Set(locales ?? [ctxLocale])].filter((l) => COMPLETE_LOCALES.includes(l));
  if (ls.length < 2) return [];
  const out: Array<{ lang: string; href: string }> = ls.map((l) => ({
    lang: l,
    href: `${siteUrl(base)}${localePath(l, path)}`,
  }));
  out.push({ lang: "x-default", href: `${siteUrl(base)}${localePath("tr", path)}` });
  return out;
}

/**
 * Build the contract SEO block for a page from stored fields. Pure: no I/O, deterministic.
 * Titles <= 65 chars (cut on a word boundary), descriptions 140-160, self-canonical (non-indexable
 * articles canonicalise to their Story), robots from the indexation decision, hreflang only for
 * complete locales that really exist for the page, JSON-LD built from stored fields.
 */
export function buildSeoBlock(subject: SeoSubject, ctx: SeoCtx): SeoBlock {
  const locale: Locale = ctx.locale ?? "tr";
  const tpl = loadTemplates(locale);
  const bv = brandVarsFor(locale);
  const base = siteUrl(ctx.base);
  const abs = (path: string) => `${base}${localePath(locale, path)}`;
  const home = { name: tpl.labels.breadcrumbHome as string, url: abs("/") };
  const policy = loadIndexationPolicy();
  const og = (p: string) => `${base}${p}`;

  if (subject.kind === "article" || subject.kind === "story") {
    const isArticle = subject.kind === "article";
    const selfPath = isArticle
      ? articlePath(subject.category, subject.slug, subject.shortId)
      : storyPath(subject.slug, subject.shortId);
    const storyRef = isArticle ? subject.story : null;
    const canonicalPath =
      isArticle && !subject.decision.indexable && subject.decision.status === 200 && storyRef
        ? storyPath(storyRef.slug, storyRef.shortId)
        : selfPath;
    const canonical = abs(canonicalPath);
    const headline = cleanText(subject.headline);
    const title = fitTitle(tpl.title[subject.kind] as string, { ...bv, headline }, "headline");
    const sourceName = isArticle ? subject.source.name : (subject.sources[0]?.name ?? brand.name);
    const fillerVars = {
      ...bv,
      source: sourceName,
      count: String(isArticle ? 1 : subject.sources.length),
    };
    const base0 = (subject.summary || (isArticle ? subject.excerpt : "") || headline) as string;
    const description = fitDescription(
      base0,
      (tpl.fillers[subject.kind] ?? []).map((f) => fill(f, fillerVars)),
    );
    const ogImage = og(`/og/${subject.kind}/${subject.shortId}.png`);
    const images = [subject.imageUrl, ogImage].filter((x): x is string => !!x);
    const catPath = `/${subject.category}`;
    const breadcrumbs = [
      home,
      { name: categoryLabel(subject.category, locale), url: abs(catPath) },
      { name: cutOnWord(headline, 80), url: canonical },
    ];
    const sources = isArticle
      ? [{ url: subject.source.url, name: subject.source.name, title: headline }]
      : subject.sources;
    const jsonLd: JsonLdNode[] = [
      newsArticleNode({
        canonical,
        base,
        headline,
        description,
        images,
        datePublished: iso(subject.publishedAt),
        dateModified: iso(subject.modifiedAt ?? subject.publishedAt),
        inLanguage: isArticle ? (subject.lang ?? locale) : locale,
        section: categoryLabel(subject.category, locale),
        sources,
        creditText: fill(tpl.labels.creditText as string, { source: sourceName }),
        ...(subject.keywords ? { keywords: subject.keywords } : {}),
      }),
      breadcrumbNode(breadcrumbs),
    ];
    const robots = subject.decision.robots;
    return {
      title,
      description,
      canonical,
      robots,
      indexable: subject.decision.indexable,
      ogImage,
      hreflang: subject.decision.indexable ? hreflangFor(base, selfPath, subject.locales, locale) : [],
      ogTitle: title,
      ogDescription: description,
      ogType: "article",
      twitterCard: "summary_large_image",
      ogLocale: tpl.ogLocale,
      siteName: brand.name,
      breadcrumbs,
      jsonLd,
      reasons: subject.decision.reasons,
    };
  }

  if (subject.kind === "home") {
    const title = fill(tpl.title.home as string, bv);
    const description = fitDescription(fill(tpl.description.home as string, bv), []);
    const canonical = abs("/");
    return {
      title,
      description,
      canonical,
      robots: SEO_ROBOTS_INDEX,
      indexable: true,
      ogImage: og(OG_DEFAULT_PATH),
      hreflang: hreflangFor(base, "/", subject.locales ?? [...COMPLETE_LOCALES], locale),
      ogTitle: title,
      ogDescription: description,
      ogType: "website",
      twitterCard: "summary_large_image",
      ogLocale: tpl.ogLocale,
      siteName: brand.name,
      breadcrumbs: [home],
      jsonLd: [organizationNode(base), webSiteNode(base, locale), breadcrumbNode([home])],
      reasons: [],
    };
  }

  // hub
  const page = subject.page && subject.page > 1 ? subject.page : 1;
  const deep = page > policy.hubs.crawlablePaginationMaxPage;
  const thin = (subject.items?.length ?? policy.hubs.minItems) < policy.hubs.minItems && page === 1;
  const indexable = !deep && !thin;
  const reasons = [...(deep ? ["pagination_too_deep"] : []), ...(thin ? ["thin_hub"] : [])];
  const nameForTitle = page > 1 ? `${subject.name} - ${tpl.labels.page} ${page}` : subject.name;
  const title = fitTitle(tpl.title[subject.hub] as string, { ...bv, name: nameForTitle }, "name");
  const description = fitDescription(
    fill(tpl.description[subject.hub] as string, { ...bv, name: subject.name }),
    [fill((tpl.fillers.article ?? [])[2] ?? "", bv)],
  );
  const canonical = abs(subject.path) + (page > 1 ? `?page=${page}` : "");
  const crumbs = [home];
  if (subject.parent) crumbs.push({ name: subject.parent.name, url: abs(subject.parent.path) });
  crumbs.push({ name: subject.name, url: abs(subject.path) });
  const jsonLd: JsonLdNode[] = [breadcrumbNode(crumbs)];
  if (subject.items?.length)
    jsonLd.push(
      itemListNode(
        subject.items.slice(0, 50).map((i) => ({ name: i.name, url: abs(i.path) })),
        subject.name,
      ),
    );
  return {
    title,
    description,
    canonical,
    robots: indexable ? SEO_ROBOTS_INDEX : SEO_ROBOTS_NOINDEX,
    indexable,
    ogImage: og(
      subject.hub === "category" && subject.ogSlug ? `/og/category/${subject.ogSlug}.png` : OG_DEFAULT_PATH,
    ),
    hreflang: indexable
      ? hreflangFor(base, subject.path, subject.locales ?? [...COMPLETE_LOCALES], locale)
      : [],
    ogTitle: title,
    ogDescription: description,
    ogType: "website",
    twitterCard: "summary_large_image",
    ogLocale: tpl.ogLocale,
    siteName: brand.name,
    breadcrumbs: crumbs,
    jsonLd,
    reasons,
  };
}
