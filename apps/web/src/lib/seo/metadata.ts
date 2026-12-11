import { brand, SEO_ROBOTS_INDEX, SEO_ROBOTS_NOINDEX, type SeoMeta } from "@ada/shared";
import type { Metadata } from "next";
import { COMPLETE_LOCALES, intlTagOf, localizedPath } from "@/i18n/locales";
import { ogFallbackUrl, ogImageUrl } from "./og";
import { absoluteUrl, canonicalFor, pathOf, siteOrigin } from "./site";
import { cleanText, fitDescription, fitTitle } from "./text";

type RobotsObj = NonNullable<Exclude<Metadata["robots"], string | null>>;

/** "index,follow,max-image-preview:large,max-snippet:-1" -> Next robots object. */
export function parseRobots(value: string): RobotsObj {
  const parts = value
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const out: Record<string, unknown> = {
    index: !parts.includes("noindex"),
    follow: !parts.includes("nofollow"),
  };
  for (const p of parts) {
    const [k, v] = p.split(":");
    if (!k || v === undefined) continue;
    if (k === "max-snippet" || k === "max-video-preview") out[k] = Number(v);
    else if (k === "max-image-preview") out[k] = v;
  }
  return out as RobotsObj;
}

export interface PageMetaInput {
  /** API seo fields (title/description/robots/hreflang/ogImage). Optional for client-only pages. */
  seo?: Pick<SeoMeta, "title" | "description" | "robots" | "hreflang"> | null;
  /** Locale-less path, e.g. "/gundem" or "/haber/x-abc12345". */
  path: string;
  locale: string;
  /** Used when `seo` is absent. */
  title?: string;
  description?: string;
  type?: "article" | "website";
  /** Social card subject; falls back to the brand icon. */
  og?: { kind: "story" | "article" | "category" | "rehber"; id: string } | null;
  /** Hub pagination: page n>1 gets a self canonical with ?page=n. */
  page?: number;
  /** Own pages without an API seo block that are meant to be indexed (Rehber, legal). */
  indexable?: boolean;
  /** Force noindex,follow (search, deep pages, 404 shells). */
  noindex?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  section?: string;
  /** Sentences appended when the description is shorter than 140 chars. */
  descriptionFillers?: string[];
  /** Advertise tr/en alternates (only for pages whose UI is complete in both). */
  alternatesAll?: boolean;
}

/** `generateMetadata` result for every page: one code path so rules stay identical everywhere. */
export function buildMetadata(i: PageMetaInput): Metadata {
  const origin = siteOrigin();
  const page = i.page ?? 1;
  const title = fitTitle(i.seo?.title ?? i.title ?? brand.name, brand.name);
  const description = fitDescription(i.seo?.description ?? i.description ?? "", i.descriptionFillers ?? []);
  const canonical = canonicalFor(i.path, i.locale, page, origin);
  const robotsStr = i.noindex
    ? SEO_ROBOTS_NOINDEX
    : (i.seo?.robots ?? (i.indexable ? SEO_ROBOTS_INDEX : SEO_ROBOTS_NOINDEX));

  const languages: Record<string, string> = {};
  if (!i.noindex && page === 1) {
    const apiAlt = (i.seo?.hreflang ?? []).filter((h) => COMPLETE_LOCALES.includes(h.lang as never));
    if (apiAlt.length > 0) {
      for (const h of apiAlt) languages[h.lang] = `${origin}${pathOf(h.href)}`;
      languages["x-default"] = absoluteUrl(i.path, "tr", origin);
    } else if (i.alternatesAll) {
      for (const l of COMPLETE_LOCALES) languages[l] = absoluteUrl(i.path, l, origin);
      languages["x-default"] = absoluteUrl(i.path, "tr", origin);
    }
  }

  const image = i.og ? ogImageUrl(i.og.kind, i.og.id, origin) : ogFallbackUrl(origin);
  const fullTitle = cleanText(title);
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical, ...(Object.keys(languages).length ? { languages } : {}) },
    robots: parseRobots(robotsStr),
    openGraph: {
      type: i.type ?? "website",
      siteName: brand.name,
      locale: intlTagOf(i.locale).replace("-", "_"),
      url: canonical,
      title: fullTitle,
      description,
      images: [{ url: image, ...(i.og ? { width: 1200, height: 630 } : {}), alt: fullTitle }],
      ...(i.type === "article"
        ? { publishedTime: i.publishedTime, modifiedTime: i.modifiedTime, section: i.section }
        : {}),
    },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [image] },
  };
}

export { localizedPath };
