import { type ArticleDetail, parseSlugId, type StoryDetail } from "@ada/shared";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { localizedPath } from "@/i18n/locales";
import { articleRevalidate, REVALIDATE, tags } from "@/lib/api/cache";
import { classifyApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

/** Result of resolving a `/…/{slug}-{shortId}` segment against the API. */
export type Resolved<T> = { kind: "ok"; data: T } | { kind: "gone" };

const fetchStory = cache(async (shortId: string, locale: string): Promise<Resolved<StoryDetail>> => {
  try {
    const data = await serverApi({ revalidate: REVALIDATE.story, tags: [tags.story(shortId)], locale }).story(
      shortId,
    );
    return { kind: "ok", data };
  } catch (e) {
    const k = classifyApiError(e);
    if (k === "gone") return { kind: "gone" };
    if (k === "not_found") notFound();
    throw e;
  }
});

const fetchArticle = cache(async (shortId: string, locale: string): Promise<Resolved<ArticleDetail>> => {
  try {
    const data = await serverApi({
      revalidate: REVALIDATE.article,
      tags: [tags.article(shortId)],
      locale,
    }).article(shortId);
    return { kind: "ok", data };
  } catch (e) {
    const k = classifyApiError(e);
    if (k === "gone") return { kind: "gone" };
    if (k === "not_found") notFound();
    throw e;
  }
});

function shortIdOf(segment: string): string {
  const parsed = parseSlugId(decodeURIComponent(segment));
  if (!parsed) notFound();
  return parsed.shortId;
}

/** Story by URL segment. Wrong slug/category redirects (permanent) to the canonical path. */
export async function resolveStory(segment: string, locale: string): Promise<Resolved<StoryDetail>> {
  const res = await fetchStory(shortIdOf(segment), locale);
  if (res.kind === "ok") {
    const wanted = res.data.path.split("/").pop();
    if (wanted && wanted !== decodeURIComponent(segment))
      permanentRedirect(localizedPath(res.data.path, locale));
  }
  return res;
}

/** Article by URL segment plus the category segment it was requested under. */
export async function resolveArticle(
  category: string,
  segment: string,
  locale: string,
): Promise<Resolved<ArticleDetail>> {
  const res = await fetchArticle(shortIdOf(segment), locale);
  if (res.kind === "ok") {
    const a = res.data;
    if (a.path !== `/${category}/${decodeURIComponent(segment)}`)
      permanentRedirect(localizedPath(a.path, locale));
  }
  return res;
}

export { articleRevalidate };
