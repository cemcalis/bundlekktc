"use client";

import type { CatalogPackage, CatalogSearchResult, CatalogSource } from "@ada/shared";
import { CATEGORIES } from "@ada/shared";
import { Search, X } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/States";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/categories";
import { searchCatalog } from "./api";
import { PackageCard } from "./PackageCard";
import { PackageFollowButton } from "./PackageFollowButton";
import { SourceTile } from "./SourceTile";
import { useCopy } from "./useCopy";

/** Content store: search (sources, topics, packages), package row, publisher grid with category filter. Initial data is ISR. */
export function StoreView({ packages, sources }: { packages: CatalogPackage[]; sources: CatalogSource[] }) {
  const c = useCopy();
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [result, setResult] = useState<CatalogSearchResult | null>(null);
  const [failed, setFailed] = useState(false);
  const inputId = useId();
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResult(null);
      setFailed(false);
      return;
    }
    const ctl = new AbortController();
    const id = ++seq.current;
    const t = setTimeout(() => {
      searchCatalog(term, ctl.signal)
        .then((r) => {
          if (id === seq.current) {
            setResult(r);
            setFailed(false);
          }
        })
        .catch(() => {
          if (!ctl.signal.aborted && id === seq.current) setFailed(true);
        });
    }, 220);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  const cats = useMemo(() => {
    const present = new Set(sources.map((s) => s.defaultCategory));
    return CATEGORIES.filter((x) => present.has(x.slug));
  }, [sources]);
  const shown = cat ? sources.filter((s) => s.defaultCategory === cat) : sources;
  const searching = q.trim().length > 0;
  const empty = result && !result.sources.length && !result.topics.length && !result.packages.length;

  return (
    <div className="flex flex-col gap-8">
      <search className="relative">
        <label htmlFor={inputId} className="sr-only">
          {c.searchLabel}
        </label>
        <Search
          aria-hidden
          className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-text-3"
        />
        <input
          id={inputId}
          type="search"
          inputMode="search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={c.searchPlaceholder}
          className="min-h-12 w-full rounded-pill border border-border-strong bg-surface ps-12 pe-12 text-base text-text-1 placeholder:text-text-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        />
        {q ? (
          <button
            type="button"
            onClick={() => setQ("")}
            aria-label={c.back}
            className="absolute end-1 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-pill text-text-2 hover:bg-bg-sunken"
          >
            <X aria-hidden className="size-4" />
          </button>
        ) : null}
      </search>

      {searching ? (
        <div aria-live="polite" className="flex flex-col gap-8">
          {failed ? <EmptyState compact title={c.noResults} text={c.noResultsText} /> : null}
          {empty ? <EmptyState compact title={c.noResults} text={c.noResultsText} /> : null}
          {result?.packages.length ? (
            <section aria-label={c.packages} className="flex flex-col gap-3">
              <h2 className="ada-t-h3">{c.packages}</h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {result.packages.map((p) => (
                  <li key={p.id}>
                    <PackageCard pkg={p} locale={locale} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {result?.sources.length ? (
            <section aria-label={c.publishers} className="flex flex-col gap-3">
              <h2 className="ada-t-h3">{c.publishers}</h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {result.sources.map((s) => (
                  <li key={s.id}>
                    <SourceTile source={s} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {result?.topics.length ? (
            <section aria-label={c.topics} className="flex flex-col gap-3">
              <h2 className="ada-t-h3">{c.topics}</h2>
              <ul className="flex flex-wrap gap-2">
                {result.topics.map((t) => (
                  <li key={t.slug}>
                    <Link
                      href={t.path}
                      className="ada-press inline-flex min-h-11 items-center rounded-pill border border-border-strong px-4 text-sm font-semibold hover:bg-bg-sunken"
                    >
                      {t.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : (
        <>
          <section aria-labelledby="store-packages" className="flex flex-col gap-3">
            <div>
              <h2 id="store-packages" className="ada-t-h2">
                {c.packages}
              </h2>
              <p className="ada-t-body-sm text-text-2">{c.packagesLead}</p>
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {packages.map((p) => (
                <li key={p.id}>
                  <PackageCard
                    pkg={p}
                    locale={locale}
                    action={<PackageFollowButton packageId={p.id} follows={p.follows} />}
                  />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="store-sources" className="flex flex-col gap-3">
            <h2 id="store-sources" className="ada-t-h2">
              {c.publishers}
            </h2>
            <div className="-mx-4 overflow-x-auto px-4 ada-no-scrollbar md:mx-0 md:px-0">
              <ul className="flex gap-2 md:flex-wrap">
                <li className="shrink-0">
                  <Chip
                    variant="filter"
                    selected={cat === null}
                    onClick={() => setCat(null)}
                    count={sources.length}
                  >
                    {c.allCategories}
                  </Chip>
                </li>
                {cats.map((x) => (
                  <li key={x.slug} className="shrink-0">
                    <Chip
                      variant="filter"
                      selected={cat === x.slug}
                      onClick={() => setCat(cat === x.slug ? null : x.slug)}
                      count={sources.filter((s) => s.defaultCategory === x.slug).length}
                    >
                      {categoryLabel(x.slug, locale)}
                    </Chip>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((s) => (
                <li key={s.id}>
                  <SourceTile source={s} />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
