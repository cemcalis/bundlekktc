import type { ArticleCard as ArticleCardData, ListingMeta, StoryCard as StoryCardData } from "@ada/shared";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ArticleCard } from "@/components/story/ArticleCard";
import { Breadcrumbs, type Crumb } from "@/components/ui/Breadcrumbs";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/States";
import { JsonLd } from "@/lib/seo";
import { breadcrumbNode, itemListNode } from "@/lib/seo/jsonld";
import { StoryGrid } from "../common/StoryGrid";

interface Props {
  locale: string;
  meta: Pick<ListingMeta, "title" | "description" | "path">;
  /** Overline above the h1 (e.g. "Kategori"). */
  kicker?: string;
  crumbs: Crumb[];
  page: number;
  hasNext: boolean;
  /** Query-string builder for pagination links (keeps other params). */
  basePath?: string;
  stories?: StoryCardData[];
  articles?: ArticleCardData[];
  /** Header extras: source badge, prev/next day links... */
  header?: ReactNode;
  /** Chip rows / related hubs under the header. */
  related?: ReactNode;
}

/** Shared hub layout: breadcrumbs, one h1, description, grid, crawlable pagination, ItemList JSON-LD. */
export async function HubView({
  locale,
  meta,
  kicker,
  crumbs,
  page,
  hasNext,
  stories,
  articles,
  header,
  related,
  basePath,
}: Props) {
  const t = await getTranslations("Pages.hub");
  const path = basePath ?? meta.path;
  const items = [
    ...(stories ?? []).map((s) => ({ name: s.headline.text, path: s.path })),
    ...(articles ?? []).map((a) => ({ name: a.headline.text, path: a.path })),
  ];
  const empty = items.length === 0;
  return (
    <div className="ada-container flex flex-col gap-6 py-4 md:gap-8 md:py-6">
      <JsonLd
        nodes={[
          breadcrumbNode(
            crumbs.map((c) => ({ name: c.name, path: c.path })),
            locale,
          ),
          itemListNode(meta.title, items, locale),
        ]}
      />
      <Breadcrumbs items={crumbs} />
      <header className="flex flex-col gap-3">
        {kicker ? <p className="ada-t-overline text-text-3">{kicker}</p> : null}
        <h1 className="ada-t-h1 text-balance">{meta.title}</h1>
        {meta.description ? <p className="ada-t-lead max-w-[62ch] text-text-2">{meta.description}</p> : null}
        {page > 1 ? <p className="ada-t-caption text-text-3">{t("pageOf", { n: page })}</p> : null}
        {header}
      </header>
      {related}
      {empty ? (
        <EmptyState title={t("emptyTitle")} text={t("emptyText")} />
      ) : stories ? (
        <StoryGrid stories={stories} locale={locale} priorityFirst growth />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 lg:grid-cols-3">
          {(articles ?? []).map((a) => (
            <li key={a.shortId} className="flex">
              <ArticleCard article={a} locale={locale} className="w-full" />
            </li>
          ))}
        </ul>
      )}
      {!empty && (page > 1 || hasNext) ? (
        <Pagination
          page={page}
          pageCount={hasNext ? page + 1 : page}
          hrefFor={(n) => (n > 1 ? `${path}?page=${n}` : path)}
        />
      ) : null}
    </div>
  );
}
