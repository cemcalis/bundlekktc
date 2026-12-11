import type { ArticleDetail, StoryDetail, TopicRef } from "@ada/shared";
import { brand } from "@ada/shared";
import { absoluteImage } from "./og";
import { absoluteUrl, siteOrigin } from "./site";
import { cutOnWord } from "./text";

export type JsonLd = Record<string, unknown>;
const CTX = "https://schema.org";

const orgId = (origin: string) => `${origin}/#organization`;

export function organizationNode(origin = siteOrigin(), sameAs: string[] = []): JsonLd {
  return {
    "@context": CTX,
    "@type": "NewsMediaOrganization",
    "@id": orgId(origin),
    name: brand.name,
    url: `${origin}/`,
    logo: { "@type": "ImageObject", url: `${origin}/icon-512.png`, width: 512, height: 512 },
    ...(sameAs.length ? { sameAs } : {}),
  };
}

export function webSiteNode(locale: string, origin = siteOrigin()): JsonLd {
  return {
    "@context": CTX,
    "@type": "WebSite",
    "@id": `${origin}/#website`,
    url: `${origin}/`,
    name: brand.name,
    inLanguage: locale,
    publisher: { "@id": orgId(origin) },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${absoluteUrl("/arama", locale, origin)}?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbNode(
  items: Array<{ name: string; path: string }>,
  locale: string,
  origin = siteOrigin(),
): JsonLd {
  return {
    "@context": CTX,
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: absoluteUrl(it.path, locale, origin),
    })),
  };
}

export function itemListNode(
  name: string,
  items: Array<{ name: string; path: string }>,
  locale: string,
  origin = siteOrigin(),
): JsonLd {
  return {
    "@context": CTX,
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(it.path, locale, origin),
      name: it.name,
    })),
  };
}

interface NewsArticleInput {
  canonical: string;
  headline: string;
  description: string;
  images: string[];
  datePublished: string;
  dateModified: string;
  section: string;
  locale: string;
  keywords?: string[];
  /** Entities the story is about (places, organisations, people, themes) with their hub pages. */
  topics?: TopicRef[];
  /** Publisher pages the text is based on (first = primary source). */
  sources: Array<{ name: string; url: string; title?: string }>;
  creditText?: string;
  /** CSS selectors of the read-aloud parts that really exist on the page. */
  speakable?: string[];
}

const TOPIC_TYPE: Record<TopicRef["kind"], string> = {
  place: "Place",
  org: "Organization",
  person: "Person",
  theme: "Thing",
};

/** Typed entity nodes linking to our own topic hubs (`about` = first two, `mentions` = the rest). */
export function topicNodes(topics: TopicRef[], locale: string, origin = siteOrigin()): JsonLd[] {
  return topics.map((t) => ({
    "@type": TOPIC_TYPE[t.kind],
    name: t.name,
    url: absoluteUrl(t.path, locale, origin),
  }));
}

/** NewsArticle with Google's required/recommended properties (headline <= 110, image[], dates, author, publisher). */
export function newsArticleNode(i: NewsArticleInput, origin = siteOrigin()): JsonLd {
  const cites = i.sources.map((s) => ({
    "@type": "CreativeWork",
    url: s.url,
    name: s.title ?? s.name,
    publisher: { "@type": "Organization", name: s.name },
  }));
  return {
    "@context": CTX,
    "@type": "NewsArticle",
    "@id": `${i.canonical}#article`,
    mainEntityOfPage: { "@type": "WebPage", "@id": i.canonical },
    url: i.canonical,
    headline: cutOnWord(i.headline, 110),
    description: i.description,
    ...(i.images.length ? { image: i.images } : {}),
    datePublished: i.datePublished,
    dateModified: i.dateModified,
    author: { "@type": "Organization", name: brand.name, url: `${origin}/` },
    publisher: {
      "@id": orgId(origin),
      "@type": "NewsMediaOrganization",
      name: brand.name,
      logo: { "@type": "ImageObject", url: `${origin}/icon-512.png` },
    },
    inLanguage: "tr", // our headline and summary are Turkish on every language version of the page
    articleSection: i.section,
    isAccessibleForFree: true,
    ...(i.creditText ? { creditText: i.creditText } : {}),
    ...(cites[0] ? { isBasedOn: cites[0] } : {}),
    ...(cites.length ? { citation: cites } : {}),
    ...(i.keywords?.length ? { keywords: i.keywords.join(", ") } : {}),
    ...(i.topics?.length
      ? {
          about: topicNodes(i.topics.slice(0, 2), i.locale, origin),
          ...(i.topics.length > 2 ? { mentions: topicNodes(i.topics.slice(2), i.locale, origin) } : {}),
        }
      : {}),
    // Voice/assistant surfaces read the headline and the summary block (both exist on the page).
    speakable: { "@type": "SpeakableSpecification", cssSelector: i.speakable ?? ["h1"] },
  };
}

/** Rename the first crumb ("Akış") to the visible home label so markup matches the page. */
const withHome = (c: Array<{ name: string; path: string }>, home?: string) =>
  home ? c.map((x, i) => (i === 0 ? { ...x, name: home } : x)) : c;

/** JSON-LD nodes for an Article page (NewsArticle + BreadcrumbList). */
export function articleJsonLd(
  a: ArticleDetail,
  locale: string,
  sectionName: string,
  homeName?: string,
  origin = siteOrigin(),
): JsonLd[] {
  const canonical = absoluteUrl(a.path, locale, origin);
  const img = absoluteImage(a.image?.src, origin);
  return [
    newsArticleNode(
      {
        canonical,
        headline: a.headline.text,
        description: a.summary.text ?? a.excerpt,
        images: img ? [img] : [`${origin}/og/article/${a.shortId}.png`], // branded card when there is no allowed photo
        datePublished: a.publishedAt,
        dateModified: a.updatedAt,
        section: sectionName,
        locale,
        keywords: a.topics.map((t) => t.name),
        topics: a.topics,
        sources: [{ name: a.source.name, url: a.outbound.url, title: a.headline.original }],
        creditText: a.image?.credit ?? undefined,
      },
      origin,
    ),
    breadcrumbNode(withHome(a.breadcrumbs, homeName), locale, origin),
  ];
}

/** JSON-LD nodes for a Story page. */
export function storyJsonLd(
  s: StoryDetail,
  locale: string,
  sectionName: string,
  homeName?: string,
  origin = siteOrigin(),
): JsonLd[] {
  const canonical = absoluteUrl(s.path, locale, origin);
  const img = absoluteImage(s.image?.src, origin);
  return [
    newsArticleNode(
      {
        canonical,
        headline: s.headline.text,
        description: s.summary.text ?? s.teaser,
        images: img ? [img] : [`${origin}/og/story/${s.shortId}.png`],
        datePublished: s.firstPublishedAt,
        dateModified: s.updatedAt,
        section: sectionName,
        locale,
        keywords: s.topics.map((t) => t.name),
        topics: s.topics,
        speakable: ["h1", 'section[aria-labelledby="s-summary"] p'],
        sources: s.sources.map((x) => ({
          name: x.source.name,
          url: x.outbound.url,
          title: x.article.headline.original,
        })),
      },
      origin,
    ),
    breadcrumbNode(withHome(s.breadcrumbs, homeName), locale, origin),
  ];
}

/** Serialize for an inline <script type="application/ld+json">: `<` is escaped so it can never close the tag. */
export function serializeJsonLd(node: JsonLd): string {
  return JSON.stringify(node)
    .replace(/</g, "\\u003c")
    .replace(/[\u2028\u2029]/g, "");
}
