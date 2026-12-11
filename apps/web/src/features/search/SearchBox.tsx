"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { useSuggest } from "@/lib/api/hooks";
import { cn } from "@/lib/cn";

/**
 * Search field with typeahead. Works without JS (plain GET form to /arama); with JS it adds
 * suggestions (combobox pattern: arrows move, Enter opens, Escape closes).
 */
export function SearchBox({ initial = "", autoFocus = false }: { initial?: string; autoFocus?: boolean }) {
  const t = useTranslations("Shell.search");
  const p = useTranslations("Pages.search");
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const { data } = useSuggest(q);
  const items = open && q.trim().length >= 2 ? (data?.suggestions ?? []) : [];
  const hrefOf = (i: (typeof items)[number]) => i.path ?? `/arama?q=${encodeURIComponent(i.text)}`;

  return (
    // biome-ignore lint/a11y/useSemanticElements: <search> element lacks wide support; form+role keeps submit semantics
    <form
      role="search"
      action="/arama"
      method="get"
      className="relative"
      onSubmit={(e) => {
        const sel = items[active];
        if (sel) {
          e.preventDefault();
          router.push(hrefOf(sel));
        }
      }}
    >
      <label htmlFor={`${listId}-in`} className="sr-only">
        {t("label")}
      </label>
      <div className="flex min-h-12 items-center gap-2 rounded-pill border border-border-strong bg-surface ps-4 pe-1.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-focus-ring/30">
        <Search aria-hidden className="size-5 shrink-0 text-text-3" />
        <input
          id={`${listId}-in`}
          name="q"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          // biome-ignore lint/a11y/noAutofocus: the search page exists to type into this field
          autoFocus={autoFocus}
          value={q}
          placeholder={t("placeholder")}
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && items.length) {
              e.preventDefault();
              setActive((a) => (a + 1) % items.length);
            } else if (e.key === "ArrowUp" && items.length) {
              e.preventDefault();
              setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
            } else if (e.key === "Escape") setOpen(false);
          }}
          className="h-12 min-w-0 flex-1 bg-transparent text-base text-text-1 outline-none placeholder:text-text-3 [&::-webkit-search-cancel-button]:hidden"
        />
        {q ? (
          <button
            type="button"
            aria-label={p("clear")}
            onClick={() => {
              setQ("");
              setActive(-1);
            }}
            className="inline-flex size-10 items-center justify-center rounded-pill text-text-2 hover:bg-bg-sunken"
          >
            <X aria-hidden className="size-4" />
          </button>
        ) : null}
        <button
          type="submit"
          className="ada-press inline-flex min-h-11 items-center rounded-pill bg-brand px-4 text-sm font-semibold text-brand-contrast hover:bg-brand-hover"
        >
          {t("submit")}
        </button>
      </div>
      {items.length > 0 ? (
        <div
          id={listId}
          role="listbox"
          aria-label={p("suggestions")}
          className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden ada-glass-panel rounded-lg py-1"
        >
          {items.map((s, i) => (
            <div key={`${s.kind}-${s.text}`} role="presentation">
              <Link
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                href={hrefOf(s)}
                className={cn(
                  "flex min-h-11 items-center justify-between gap-3 px-4 text-sm hover:bg-bg-sunken",
                  i === active && "bg-brand-soft text-brand-soft-text",
                )}
              >
                <span className="truncate">{s.text}</span>
                <span className="ada-t-caption shrink-0 text-text-3">
                  {p(`kind.${s.kind}` as "kind.query")}
                </span>
              </Link>
            </div>
          ))}
        </div>
      ) : null}
    </form>
  );
}
