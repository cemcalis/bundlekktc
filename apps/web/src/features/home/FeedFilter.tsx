"use client";

import { CATEGORIES, type CategorySlug, REGIONS, type Region } from "@ada/shared";
import { SlidersHorizontal } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Overlay";
import { categoryLabel } from "@/lib/categories";

export interface FeedFilterValue {
  category: CategorySlug | null;
  sort: "latest" | "popular";
  /** null = follow the header region switch */
  region: Region | null;
}
export const NO_FILTER: FeedFilterValue = { category: null, sort: "latest", region: null };
export const isFiltered = (f: FeedFilterValue) =>
  f.category !== null || f.sort !== "latest" || f.region !== null;

/** "Filtre" button + sheet (category, sort, region). The result list replaces the editorial home while active. */
export function FeedFilterButton({
  value,
  onChange,
}: {
  value: FeedFilterValue;
  onChange: (v: FeedFilterValue) => void;
}) {
  const t = useTranslations("Engage");
  const r = useTranslations("Shell.region");
  const locale = useLocale();
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const count = (value.category ? 1 : 0) + (value.sort !== "latest" ? 1 : 0) + (value.region ? 1 : 0);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setDraft(value);
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          icon={<SlidersHorizontal aria-hidden className="size-4" />}
          aria-label={count ? `${t("filter")} (${count})` : t("filter")}
        >
          {t("filter")}
          {count ? <span className="tabular-nums">· {count}</span> : null}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t("filterTitle")}
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="ghost"
              onClick={() => {
                onChange(NO_FILTER);
                setOpen(false);
              }}
            >
              {t("filterReset")}
            </Button>
            <Button
              onClick={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              {t("filterApply")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5 pt-2">
          <fieldset className="flex flex-col gap-2">
            <legend className="ada-t-label mb-2">{t("filterCategory")}</legend>
            <div className="flex flex-wrap gap-2">
              <Chip selected={draft.category === null} onClick={() => setDraft({ ...draft, category: null })}>
                {t("filterAll")}
              </Chip>
              {CATEGORIES.map((c) => (
                <Chip
                  key={c.slug}
                  selected={draft.category === c.slug}
                  onClick={() => setDraft({ ...draft, category: c.slug })}
                >
                  {categoryLabel(c.slug, locale)}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="ada-t-label mb-2">{t("filterSort")}</legend>
            <div className="flex flex-wrap gap-2">
              {(["latest", "popular"] as const).map((s) => (
                <Chip key={s} selected={draft.sort === s} onClick={() => setDraft({ ...draft, sort: s })}>
                  {t(s === "latest" ? "sortLatest" : "sortPopular")}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="ada-t-label mb-2">{t("filterRegion")}</legend>
            <div className="flex flex-wrap gap-2">
              <Chip selected={draft.region === null} onClick={() => setDraft({ ...draft, region: null })}>
                {t("filterRegionHeader")}
              </Chip>
              {REGIONS.map((x) => (
                <Chip key={x} selected={draft.region === x} onClick={() => setDraft({ ...draft, region: x })}>
                  {r(x)}
                </Chip>
              ))}
            </div>
          </fieldset>
        </div>
      </DialogContent>
    </Dialog>
  );
}
