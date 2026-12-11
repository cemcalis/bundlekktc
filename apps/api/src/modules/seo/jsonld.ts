import { brand, type JsonLdNode } from "@ada/shared";
import { cutOnWord } from "./text";

const CONTEXT = "https://schema.org";
const sameAs = () => Object.values(brand.socials).filter((u) => /^https?:\/\//.test(u));

export const siteUrl = (base: string) => base.replace(/\/$/, "");
export const orgId = (base: string) => `${siteUrl(base)}/#organization`;
export const siteId = (base: string) => `${siteUrl(base)}/#website`;
/** Publisher logo served by the web app (Google: max 60 px tall, wide format). */
export const LOGO_PATH = "/brand/logo.png";
export const OG_DEFAULT_PATH = "/og-default.png";

export function organizationNode(base: string): JsonLdNode {
  return {
    "@context": CONTEXT,
    "@type": "Organization",
    "@id": orgId(base),
    name: brand.name,
    url: `${siteUrl(base)}/`,
    logo: { "@type": "ImageObject", url: `${siteUrl(base)}${LOGO_PATH}` },
    sameAs: sameAs(),
  };
}

export function webSiteNode(base: string, inLanguage: string): JsonLdNode {
  return {
    "@context": CONTEXT,
    "@type": "WebSite",
    "@id": siteId(base),
    url: `${siteUrl(base)}/`,
    name: brand.name,
    inLanguage,
    publisher: { "@id": orgId(base) },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${siteUrl(base)}/ara?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbNode(items: Array<{ name: string; url: string }>): JsonLdNode {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

export function itemListNode(items: Array<{ name: string; url: string }>, name: string): JsonLdNode {
  return {
    "@context": CONTEXT,
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: it.url,
      name: it.name,
    })),
  };
}

export interface NewsArticleInput {
  canonical: string;
  base: string;
  headline: string;
  description: string;
  images: string[];
  datePublished: string;
  dateModified: string;
  inLanguage: string;
  section: string;
  /** publisher article URLs (isBasedOn / citation) with the source's name */
  sources: Array<{ url: string; name: string; title?: string }>;
  creditText: string;
  keywords?: string[];
}

/**
 * NewsArticle from stored fields only. Honest authorship: author and publisher are the brand
 * Organization (never an invented person); the publisher's article is `isBasedOn` / `citation`.
 */
export function newsArticleNode(i: NewsArticleInput): JsonLdNode {
  const cites = i.sources.map((s) => ({
    "@type": "CreativeWork",
    url: s.url,
    name: s.title ?? s.name,
    publisher: { "@type": "Organization", name: s.name },
  }));
  return {
    "@context": CONTEXT,
    "@type": "NewsArticle",
    "@id": `${i.canonical}#article`,
    mainEntityOfPage: { "@type": "WebPage", "@id": i.canonical },
    url: i.canonical,
    headline: cutOnWord(i.headline, 110),
    description: i.description,
    image: i.images,
    datePublished: i.datePublished,
    dateModified: i.dateModified,
    author: { "@type": "Organization", name: brand.name, url: `${siteUrl(i.base)}/` },
    publisher: {
      "@type": "Organization",
      "@id": orgId(i.base),
      name: brand.name,
      logo: { "@type": "ImageObject", url: `${siteUrl(i.base)}${LOGO_PATH}` },
    },
    inLanguage: i.inLanguage,
    articleSection: i.section,
    isAccessibleForFree: true,
    creditText: i.creditText,
    ...(cites[0] ? { isBasedOn: cites[0] } : {}),
    ...(cites.length ? { citation: cites } : {}),
    ...(i.keywords?.length ? { keywords: i.keywords.join(", ") } : {}),
  };
}
