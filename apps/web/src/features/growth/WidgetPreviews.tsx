"use client";

import { brand } from "@ada/shared";
import { Newspaper, TrendingUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { formatClock, formatRelative } from "@/lib/format";

/** Live previews of the home-screen widgets: the same `GET /v1/widget/top?kind=` JSON the native widgets read. */
const KINDS = ["top", "trending", "markets", "briefing"] as const;
type Kind = (typeof KINDS)[number];

interface StoryItem {
  title: string;
  source: string;
  categoryLabel: string;
  at: string;
  breaking: boolean;
}
interface Payload {
  kind: Kind;
  items?: (StoryItem & { headline?: string })[];
  rates?: { code: string; label: string; value: number; changePct: number | null }[];
  asOf?: string | null;
  stale?: boolean;
  edition?: "morning" | "evening" | null;
  title?: string | null;
}

function usePayload(kind: Kind, locale: string) {
  const [state, setState] = useState<{ data: Payload | null; loading: boolean }>({
    data: null,
    loading: true,
  });
  useEffect(() => {
    const ac = new AbortController();
    setState({ data: null, loading: true });
    fetch(
      `/api/v1/widget/top?kind=${kind}&locale=${locale}${kind === "top" || kind === "trending" ? "&limit=3" : ""}`,
      { signal: ac.signal },
    )
      .then((r) => (r.ok ? (r.json() as Promise<Payload>) : null))
      .then((data) => setState({ data, loading: false }))
      .catch(() => !ac.signal.aborted && setState({ data: null, loading: false }));
    return () => ac.abort();
  }, [kind, locale]);
  return state;
}

function Frame({ kind, children }: { kind: Kind; children: React.ReactNode }) {
  const t = useTranslations("Growth.widgetsPage");
  return (
    <figure className="flex flex-col gap-2">
      <div className="ada-glass ada-glass-thin flex min-h-40 flex-col gap-2 rounded-xl p-4 text-text-1">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-6 items-center justify-center rounded-md bg-brand text-brand-contrast">
            <Newspaper aria-hidden className="size-3.5" />
          </span>
          <span className="ada-t-label-sm text-text-2">{brand.name}</span>
        </div>
        {children}
      </div>
      <figcaption className="ada-t-caption text-center text-text-3">{t(`kind.${kind}`)}</figcaption>
    </figure>
  );
}

function Preview({ kind }: { kind: Kind }) {
  const locale = useLocale();
  const t = useTranslations("Growth.widgetsPage");
  const { data, loading } = usePayload(kind, locale);
  let body: React.ReactNode;
  if (loading) {
    body = (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">{t(`kind.${kind}`)}</span>
        <div className="h-4 w-4/5 rounded-sm bg-bg-sunken" />
        <div className="h-4 w-3/5 rounded-sm bg-bg-sunken" />
        <div className="h-4 w-2/3 rounded-sm bg-bg-sunken" />
      </div>
    );
  } else if (kind === "markets") {
    body = data?.rates?.length ? (
      <ul className="grid grid-cols-3 gap-2">
        {data.rates.map((r) => (
          <li key={r.code} className="flex flex-col rounded-md bg-bg-sunken p-2">
            <span className="ada-t-caption text-text-3">{r.label}</span>
            <span className="ada-t-label tabular-nums">
              {r.value.toLocaleString(locale, { maximumFractionDigits: 2 })}
            </span>
            {r.changePct !== null ? (
              <span
                className={cn(
                  "ada-t-caption tabular-nums",
                  r.changePct >= 0 ? "text-success" : "text-warning",
                )}
              >
                {r.changePct >= 0 ? "+" : ""}
                {r.changePct.toLocaleString(locale, { maximumFractionDigits: 2 })}%
              </span>
            ) : null}
          </li>
        ))}
        {data.asOf ? (
          <li className="ada-t-caption col-span-3 text-text-3">{formatClock(data.asOf, locale)}</li>
        ) : null}
      </ul>
    ) : (
      <p className="ada-t-body-sm text-text-3">{t("previewEmpty")}</p>
    );
  } else if (!data?.items?.length) {
    body = <p className="ada-t-body-sm text-text-3">{t("previewEmpty")}</p>;
  } else if (kind === "briefing") {
    body = (
      <>
        {data.title ? <p className="ada-t-label line-clamp-2">{data.title}</p> : null}
        <ul className="flex flex-col gap-1.5">
          {data.items.map((i) => (
            <li key={i.headline ?? i.title} className="ada-t-body-sm line-clamp-2 text-text-2">
              {i.headline ?? i.title}
            </li>
          ))}
        </ul>
      </>
    );
  } else {
    body = (
      <ul className="flex flex-col gap-2">
        {data.items.map((i, n) => (
          <li key={i.title} className="flex items-start gap-2">
            {kind === "trending" ? (
              <span className="ada-t-label-sm mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-pill bg-brand-soft text-brand-soft-text tabular-nums">
                {n + 1}
              </span>
            ) : null}
            <span className="min-w-0">
              <span className="ada-t-body-sm line-clamp-2 font-semibold">{i.title}</span>
              <span className="ada-t-caption flex items-center gap-1 text-text-3">
                {kind === "trending" ? <TrendingUp aria-hidden className="size-3" /> : null}
                {i.source} · {formatRelative(i.at, locale)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    );
  }
  return <Frame kind={kind}>{body}</Frame>;
}

export function WidgetPreviews() {
  const t = useTranslations("Growth.widgetsPage");
  return (
    <section aria-labelledby="gw-previews" className="flex flex-col gap-3">
      <div>
        <h2 id="gw-previews" className="ada-t-h2">
          {t("previewsTitle")}
        </h2>
        <p className="ada-t-body-sm text-text-2">{t("previewsNote")}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {KINDS.map((k) => (
          <Preview key={k} kind={k} />
        ))}
      </div>
    </section>
  );
}
