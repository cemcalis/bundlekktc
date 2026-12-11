import type { SearchResponse, Topic } from "@ada/shared";
import { CATEGORIES } from "@ada/shared";
import { getTranslations } from "next-intl/server";
import { ArticleCard } from "@/components/story/ArticleCard";
import { ChipLink } from "@/components/ui/Chip";
import { LiquidNav } from "@/components/ui/LiquidNav";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { EmptyState } from "@/components/ui/States";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { StoryGrid } from "../common/StoryGrid";
import { SearchBox } from "./SearchBox";

export const SEARCH_TYPES = ["all", "stories", "sources", "topics", "authors"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export function searchHref(q: string, type: SearchType, category?: string): string {
  const u = new URLSearchParams({ q });
  if (type !== "all") u.set("type", type);
  if (category) u.set("category", category);
  return `/arama?${u.toString()}`;
}

/** /arama: always noindex; SSR results so shared links work without JS. */
export async function SearchPage({
  q,
  type,
  category,
  results,
  failed,
  topics,
  locale,
}: {
  q: string;
  type: SearchType;
  category?: string;
  results: SearchResponse | null;
  failed: boolean;
  topics: Topic[];
  locale: string;
}) {
  const t = await getTranslations("Pages.search");
  const noResults = await getTranslations("state");
  const total = results
    ? results.stories.length + results.sources.length + results.topics.length + results.authors.length
    : 0;
  const tab = (id: SearchType) =>
    cn(
      "ada-t-label relative z-[1] inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-3.5 transition-colors duration-[var(--ada-dur-fast)]",
      id === type ? "text-brand-soft-text" : "text-text-2 hover:text-text-1",
    );
  return (
    <div className="ada-container flex flex-col gap-6 py-4 md:py-8">
      <h1 className="ada-t-h1">{q ? t("resultsFor", { q }) : t("title")}</h1>
      <div className="max-w-[720px]">
        <SearchBox initial={q} autoFocus={!q} />
      </div>

      {q ? (
        <>
          <LiquidNav label={t("types")}>
            {SEARCH_TYPES.map((id) => (
              <Link
                key={id}
                href={searchHref(q, id, category)}
                aria-current={id === type ? "page" : undefined}
                className={tab(id)}
              >
                {t(`tab.${id}` as "tab.all")}
              </Link>
            ))}
          </LiquidNav>
          {type === "all" || type === "stories" ? (
            <ul className="flex flex-wrap gap-2" aria-label={t("filters")}>
              <li>
                <ChipLink href={searchHref(q, type)} variant="filter" selected={!category}>
                  {t("allCategories")}
                </ChipLink>
              </li>
              {CATEGORIES.map((c) => (
                <li key={c.slug}>
                  <ChipLink
                    href={searchHref(q, type, c.slug)}
                    variant="filter"
                    selected={category === c.slug}
                  >
                    {categoryLabel(c.slug, locale)}
                  </ChipLink>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}

      {failed ? (
        <EmptyState title={t("failedTitle")} text={t("failedText")} />
      ) : q && results && total === 0 && results.articles.length === 0 ? (
        <EmptyState title={noResults("noResults", { query: q })} text={t("noResultsHelp")} />
      ) : results ? (
        <div className="flex flex-col gap-8">
          {results.stories.length > 0 ? (
            <section aria-labelledby="r-stories" className="flex flex-col gap-4">
              <h2 id="r-stories" className="ada-t-h3">
                {t("tab.stories")}
              </h2>
              <StoryGrid stories={results.stories} locale={locale} />
            </section>
          ) : null}
          {results.articles.length > 0 && type === "all" ? (
            <section aria-labelledby="r-articles" className="flex flex-col gap-4">
              <h2 id="r-articles" className="ada-t-h3">
                {t("articles")}
              </h2>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.articles.map((a) => (
                  <li key={a.shortId} className="flex">
                    <ArticleCard article={a} locale={locale} variant="compact" className="w-full" />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {results.sources.length > 0 ? (
            <section aria-labelledby="r-sources" className="flex flex-col gap-4">
              <h2 id="r-sources" className="ada-t-h3">
                {t("tab.sources")}
              </h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {results.sources.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/kaynak/${s.id}`}
                      className="ada-press flex min-h-14 items-center rounded-lg ada-card p-3 shadow-e1 hover:border-border-strong"
                    >
                      <SourceBadge source={s} size="lg" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {results.authors.length > 0 ? (
            <section aria-labelledby="r-authors" className="flex flex-col gap-3">
              <h2 id="r-authors" className="ada-t-h3">
                {t("tab.authors")}
              </h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {results.authors.map((a) => (
                  <li key={a.key}>
                    <Link
                      href={a.path}
                      className="ada-press flex min-h-14 flex-col justify-center rounded-lg ada-card p-3 shadow-e1 hover:border-border-strong"
                    >
                      <span className="ada-t-label">{a.name}</span>
                      {a.sourceName ? (
                        <span className="ada-t-caption text-text-3">{a.sourceName}</span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {results.topics.length > 0 ? (
            <section aria-labelledby="r-topics" className="flex flex-col gap-3">
              <h2 id="r-topics" className="ada-t-h3">
                {t("tab.topics")}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {results.topics.map((tp) => (
                  <li key={tp.slug}>
                    <ChipLink href={tp.path}>{tp.name}</ChipLink>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {!q && topics.length > 0 ? (
        <section aria-labelledby="r-popular" className="flex flex-col gap-3">
          <h2 id="r-popular" className="ada-t-h3">
            {t("popularTopics")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {topics.slice(0, 14).map((tp) => (
              <li key={tp.slug}>
                <ChipLink href={tp.path}>{tp.name}</ChipLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
