"use client";
import { intlTagOf } from "@/i18n/locales";

import { CATEGORIES } from "@ada/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, CloudSun, Heart, Menu, Plus } from "lucide-react";
import { useLocale } from "next-intl";
import { useMemo } from "react";
import { DialogClose, Sheet, SheetContent, SheetTrigger } from "@/components/ui/Overlay";
import { Link } from "@/i18n/navigation";
import { getBrowserApi } from "@/lib/api/client";
import { useService } from "@/lib/api/hooks";
import { categoryLabel } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { useProfile } from "../profile/ProfileProvider";
import { fillCopy } from "./copy";
import { topicValue } from "./home-tabs";
import { useHomeCopy } from "./use-copy";

const money = (n: number, locale: string, digits: number) =>
  new Intl.NumberFormat(intlTagOf(locale), {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);

function Count({ n }: { n: number | null }) {
  const c = useHomeCopy();
  return (n ?? 0) > 0 ? (
    <span className="ada-t-caption text-text-3">{fillCopy(c.count, { count: n ?? 0 })}</span>
  ) : null;
}

/**
 * Menu sheet of the home page (bottom sheet on phones, side drawer from 768 px): markets and weather, "Benim Ada'm",
 * the topics you follow and the busiest topics of the week with real story counts and one-tap follow / unfollow,
 * and the categories. Everything inside loads only when it is opened.
 */
export function TopicDrawer({ onSelectTab }: { onSelectTab: (value: string) => void }) {
  const c = useHomeCopy();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={c.menu}
          className="ada-press ada-hide-easy inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-text-1 hover:bg-[color-mix(in_srgb,var(--ada-text-1)_7%,transparent)]"
        >
          <Menu aria-hidden className="size-5" />
        </button>
      </SheetTrigger>
      <SheetContent title={c.drawerTitle} description={c.drawerLead} hideTitle={false}>
        <DrawerBody onSelectTab={onSelectTab} />
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({ onSelectTab }: { onSelectTab: (value: string) => void }) {
  const c = useHomeCopy();
  const locale = useLocale();
  const profile = useProfile();
  const topics = useQuery({
    queryKey: ["topics"],
    queryFn: () => getBrowserApi().topics(),
    staleTime: 300_000,
  });
  const followed = useMemo(
    () => new Set((profile.profile?.follows ?? []).filter((f) => f.kind === "topic").map((f) => f.ref)),
    [profile.profile],
  );
  const items = topics.data?.items ?? [];
  const mine = items.filter((x) => followed.has(x.slug));
  const suggested = items.filter((x) => !followed.has(x.slug)).slice(0, 10);
  const anyBusy = suggested.some((x) => (x.storyCount7d ?? 0) > 0);

  const row = (x: (typeof items)[number], on: boolean) => (
    <li key={x.slug} className="flex min-h-14 items-center gap-2">
      {on ? (
        <DialogClose asChild>
          <button
            type="button"
            onClick={() => onSelectTab(topicValue(x.slug))}
            className="ada-press flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center text-start"
          >
            <span className="ada-t-body truncate text-text-1">{x.name}</span>
            <Count n={x.storyCount7d} />
          </button>
        </DialogClose>
      ) : (
        <Link href={x.path} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center no-underline">
          <span className="ada-t-body truncate text-text-1">{x.name}</span>
          <Count n={x.storyCount7d} />
        </Link>
      )}
      <button
        type="button"
        aria-pressed={on}
        aria-label={fillCopy(on ? c.unfollowA11y : c.followA11y, { name: x.name })}
        onClick={() => void profile.toggleFollow("topic", x.slug)}
        className={cn(
          "ada-press ada-t-label-sm inline-flex min-h-11 shrink-0 items-center gap-1 rounded-pill border px-3",
          on ? "border-border text-text-2" : "border-brand bg-brand-soft font-bold text-brand-soft-text",
        )}
      >
        {on ? <Check aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
        {on ? c.unfollow : c.follow}
      </button>
    </li>
  );

  return (
    <div className="flex flex-col gap-6 pb-4">
      <Markets />
      <Link
        href="/benim-adam"
        className="ada-press flex min-h-12 items-center gap-3 font-semibold text-text-1 no-underline"
      >
        <Heart aria-hidden className="size-5 text-brand" />
        <span className="min-w-0 flex-1">{c.mine}</span>
        <ChevronRight aria-hidden className="size-4 text-text-3 rtl:-scale-x-100" />
      </Link>
      <section aria-labelledby="drawer-following" className="flex flex-col gap-1">
        <h3 id="drawer-following" className="ada-t-overline text-text-2">
          {c.following}
        </h3>
        {mine.length > 0 ? (
          <ul>{mine.map((x) => row(x, true))}</ul>
        ) : (
          <p className="ada-t-body-sm text-text-3">{c.followingEmpty}</p>
        )}
      </section>
      {suggested.length > 0 ? (
        <section aria-labelledby="drawer-suggested" className="flex flex-col gap-1">
          <h3 id="drawer-suggested" className="ada-t-overline text-text-2">
            {anyBusy ? c.trending : c.discover}
          </h3>
          <ul>{suggested.map((x) => row(x, false))}</ul>
        </section>
      ) : topics.isError ? (
        <p className="ada-t-body-sm text-text-3">{c.loadFailed}</p>
      ) : null}
      <section aria-labelledby="drawer-cats" className="flex flex-col gap-1">
        <h3 id="drawer-cats" className="ada-t-overline text-text-2">
          {c.categories}
        </h3>
        <ul>
          {CATEGORIES.map((cat) => (
            <li key={cat.slug}>
              <Link
                href={`/${cat.slug}`}
                className="ada-press flex min-h-12 items-center text-text-1 no-underline"
              >
                <span className="min-w-0 flex-1">{categoryLabel(cat.slug, locale)}</span>
                <ChevronRight aria-hidden className="size-4 text-text-3 rtl:-scale-x-100" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Weather + USD / EUR / GBP / gram gold in TRY. Calm "veri yok" when a source is down; last values stay, dimmed. */
function Markets() {
  const c = useHomeCopy();
  const locale = useLocale();
  const fx = useService("fx");
  const gold = useService("gold");
  const wx = useService("weather", { district: "lefkosa" });
  const rates = (["USD", "EUR", "GBP"] as const)
    .map((code) => fx.data?.rates.find((r) => r.code === code))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));
  const gram = gold.data?.items.find((i) => i.kind === "gram");
  const gramValue = gram?.sell ?? gram?.buy ?? null;
  const down = rates.length === 0 && gramValue === null;
  const loading = fx.isLoading || gold.isLoading || wx.isLoading;
  if (loading && down && !wx.data) return null;
  const cells = [
    ...rates.map((r) => ({
      key: r.code,
      label: r.code,
      value: money(r.mid ?? r.sell ?? r.buy ?? 0, locale, 2),
      delta: r.changePct,
    })),
    ...(gramValue !== null
      ? [{ key: "gram", label: c.gram, value: money(gramValue, locale, 0), delta: gram?.changePct ?? null }]
      : []),
  ];
  return (
    <section aria-labelledby="drawer-markets" className="ada-card flex flex-col gap-3 rounded-lg p-4">
      <h3 id="drawer-markets" className="ada-t-overline text-text-2">
        {c.marketsTitle}
      </h3>
      <p className="flex items-center gap-2 text-text-1">
        <CloudSun aria-hidden className="size-5 text-brand" />
        {wx.data ? (
          <span>
            <b className="tabular-nums">{Math.round(wx.data.current.tempC)}°</b>{" "}
            <span className="ada-t-body-sm text-text-2">{wx.data.current.conditionLabel}</span>
          </span>
        ) : (
          <span className="ada-t-body-sm text-text-3">{c.weatherNone}</span>
        )}
      </p>
      {down ? (
        <p className="ada-t-body-sm text-text-3">{c.marketsNone}</p>
      ) : (
        <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-3", (fx.isError || gold.isError) && "opacity-70")}>
          {cells.map((m) => (
            <div key={m.key} className="flex flex-col">
              <dt className="ada-t-label-sm text-text-2">{m.label}</dt>
              <dd className="flex flex-wrap items-center gap-x-2 text-text-1">
                <b className="tabular-nums">{m.value}</b>
                {m.delta !== null ? (
                  <span
                    className={cn(
                      "ada-t-caption tabular-nums",
                      m.delta >= 0 ? "text-success" : "text-accent-text",
                    )}
                  >
                    {m.delta >= 0 ? "+" : ""}
                    {m.delta.toLocaleString(intlTagOf(locale), {
                      maximumFractionDigits: 1,
                    })}
                    %
                  </span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
