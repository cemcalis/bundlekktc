import type { ArticleListing, AuthorDetail, PublicSource, StoryListing } from "@ada/shared";
import { notFound } from "next/navigation";
import { cache } from "react";
import { REVALIDATE, tags } from "@/lib/api/cache";
import { classifyApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { HUB_PAGE_SIZE, loadPage } from "./paged";

async function guard<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (e) {
    const k = classifyApiError(e);
    if (k === "not_found" || k === "gone") notFound();
    throw e;
  }
}

const api = (locale: string, tag: string, revalidate: number = REVALIDATE.hub) =>
  serverApi({ revalidate, tags: [tag], locale });
const limit = HUB_PAGE_SIZE;

export const loadCategoryHub = cache(
  (slug: string, page: number, locale: string): Promise<StoryListing> =>
    guard(
      loadPage((cursor) => api(locale, tags.hub("category", slug)).category(slug, { limit, cursor }), page),
    ),
);

export const loadTopicHub = cache(
  (slug: string, page: number, locale: string): Promise<StoryListing> =>
    guard(loadPage((cursor) => api(locale, tags.hub("topic", slug)).topic(slug, { limit, cursor }), page)),
);

export const loadDistrictHub = cache(
  (id: string, page: number, locale: string): Promise<StoryListing> =>
    guard(loadPage((cursor) => api(locale, tags.hub("district", id)).district(id, { limit, cursor }), page)),
);

export const loadSourceHub = cache(
  async (
    id: string,
    page: number,
    locale: string,
  ): Promise<{ source: PublicSource; listing: ArticleListing }> => {
    const [source, listing] = await Promise.all([
      guard(api(locale, tags.hub("source", id)).source(id)),
      guard(
        loadPage((cursor) => api(locale, tags.hub("source", id)).sourceArticles(id, { limit, cursor }), page),
      ),
    ]);
    return { source, listing };
  },
);

export const loadArchiveHub = cache(
  (date: string, page: number, locale: string, past: boolean): Promise<ArticleListing> =>
    guard(
      loadPage(
        (cursor) =>
          api(locale, tags.hub("archive", date), past ? REVALIDATE.archivePast : REVALIDATE.hub).archive(
            date,
            { limit, cursor },
          ),
        page,
      ),
    ),
);

export const loadAuthorHub = cache(
  (key: string, page: number, locale: string): Promise<AuthorDetail> =>
    guard(
      loadPage<AuthorDetail & { nextCursor: string | null }>(
        (cursor) =>
          api(locale, tags.hub("author", key))
            .author(key, { limit, cursor })
            .then((r) => ({ ...r, nextCursor: r.listing.nextCursor })),
        page,
      ),
    ),
);
