"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { useAdminQuery } from "../client";
import { fmtNum } from "../format";
import { useL, useLang } from "../runtime";
import { Async, Card, EmptyBox, PageHeader, SegTabs, Stat, Table, Td, Th, Tr } from "../ui";

interface Overview {
  range: { from: string; to: string };
  channels: { channel: string; opens: number; views: number; shares: number; uniques: number }[];
  topStories: {
    shortId: string;
    headline: string | null;
    path: string | null;
    views: number;
    shares: number;
    summaryOpens: number;
  }[];
  sharesByPlatform: { platform: string; shares: number }[];
  searches: { query: string; count: number }[];
  series: Record<"storyViews" | "appOpens" | "outboundClicks" | "shares", Record<string, number>>;
}
interface Retention {
  retention: { day: number; cohort: number; returned: number; rate: number | null }[];
  note: string;
}

const CHANNELS = ["whatsapp", "facebook", "instagram", "google"] as const;
const CH_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  instagram: "Instagram",
  google: "Google",
  direct: "Direct",
  other: "Other",
};

function Spark({ data, label }: { data: Record<string, number>; label: string }) {
  const days = Object.keys(data).sort();
  const vals = days.map((d) => data[d] ?? 0);
  const max = Math.max(1, ...vals);
  const W = 240;
  const H = 56;
  const pts = vals
    .map(
      (v, i) => `${vals.length === 1 ? W / 2 : (i / (vals.length - 1)) * W},${H - 4 - (v / max) * (H - 8)}`,
    )
    .join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-14 w-full text-brand">
      <title>{label}</title>
      {vals.length ? (
        <polyline
          points={pts}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}
    </svg>
  );
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

export function Analytics() {
  const L = useL();
  const { lang } = useLang();
  const [days, setDays] = useState("7");
  const q = useAdminQuery<Overview>(["analytics", days], `analytics/overview?days=${days}`);
  const ret = useAdminQuery<Retention>(["analytics", "retention"], "analytics/retention");
  const nf = (n: number) => fmtNum(n, lang);

  return (
    <>
      <PageHeader
        title={L("Analitik", "Analytics")}
        subtitle={L(
          "Gizlilik gereği anonim ve toplulaştırılmış veriler; küçük sayılar (k<3) gösterilmez.",
          "Anonymous, aggregated data by design; small counts (k<3) are never shown.",
        )}
        actions={
          <SegTabs
            label={L("Aralık", "Range")}
            value={days}
            onChange={setDays}
            options={[
              { value: "7", label: L("7 gün", "7 days") },
              { value: "14", label: L("14 gün", "14 days") },
              { value: "30", label: L("30 gün", "30 days") },
            ]}
          />
        }
      />
      <Async q={q} rows={6}>
        {(d) => {
          const byCh = new Map(d.channels.map((c) => [c.channel, c]));
          const maxOpens = Math.max(1, ...d.channels.map((c) => c.opens + c.views));
          return (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label={L("Haber görüntüleme", "Story views")} value={nf(sum(d.series.storyViews))} />
                <Stat label={L("Uygulama açılışı", "App opens")} value={nf(sum(d.series.appOpens))} />
                <Stat label={L("Paylaşım", "Shares")} value={nf(sum(d.series.shares))} />
                <Stat
                  label={L("Kaynağa tıklama", "Outbound clicks")}
                  value={nf(sum(d.series.outboundClicks))}
                />
              </div>

              <Card title={L("Kanal atfı", "Channel attribution")} bodyClassName="flex flex-col gap-3">
                {CHANNELS.map((k) => {
                  const c = byCh.get(k) ?? { channel: k, opens: 0, views: 0, shares: 0, uniques: 0 };
                  const total = c.opens + c.views;
                  return (
                    <div
                      key={k}
                      className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 text-[0.875rem]"
                    >
                      <span className="font-semibold">{CH_LABEL[k]}</span>
                      <div
                        className="h-3 overflow-hidden rounded-pill bg-bg-sunken"
                        role="img"
                        aria-label={`${CH_LABEL[k]} ${nf(total)}`}
                      >
                        <div
                          className="h-full rounded-pill bg-brand"
                          style={{ width: `${(total / maxOpens) * 100}%` }}
                        />
                      </div>
                      <span className="whitespace-nowrap tabular-nums text-text-2">
                        {nf(c.views)} {L("görüntüleme", "views")} · {nf(c.opens)} {L("açılış", "opens")} ·{" "}
                        {nf(c.shares)} {L("paylaşım", "shares")}
                      </span>
                    </div>
                  );
                })}
              </Card>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card title={L("Günlük haber görüntüleme", "Daily story views")}>
                  <Spark
                    data={d.series.storyViews}
                    label={L("Günlük haber görüntüleme", "Daily story views")}
                  />
                  <p className="mt-1 text-[0.8125rem] text-text-3">
                    {d.range.from} - {d.range.to}
                  </p>
                </Card>
                <Card
                  title={L("Platforma göre paylaşım", "Shares by platform")}
                  bodyClassName="flex flex-col gap-2"
                >
                  {d.sharesByPlatform.length === 0 ? (
                    <p className="text-[0.875rem] text-text-2">
                      {L("Bu aralıkta paylaşım yok.", "No shares in this range.")}
                    </p>
                  ) : (
                    d.sharesByPlatform.map((p) => (
                      <div key={p.platform} className="flex items-center justify-between text-[0.875rem]">
                        <span className="capitalize">{p.platform}</span>
                        <span className="font-semibold tabular-nums">{nf(p.shares)}</span>
                      </div>
                    ))
                  )}
                </Card>
              </div>

              <Card title={L("En çok okunan haberler", "Top stories")} bodyClassName="p-0">
                {d.topStories.length === 0 ? (
                  <div className="p-4">
                    <EmptyBox
                      title={L("Henüz veri yok", "No data yet")}
                      hint={L(
                        "Okuyucu etkinliği geldikçe burada listelenir.",
                        "Fills in as reader activity arrives.",
                      )}
                    />
                  </div>
                ) : (
                  <Table className="rounded-none border-0">
                    <thead>
                      <tr>
                        <Th>{L("Haber", "Story")}</Th>
                        <Th className="text-end">{L("Görüntüleme", "Views")}</Th>
                        <Th className="text-end">{L("Paylaşım", "Shares")}</Th>
                        <Th className="text-end">{L("Özet açma", "Summary opens")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.topStories.map((s) => (
                        <Tr key={s.shortId}>
                          <Td className="max-w-[420px] truncate">{s.headline ?? s.shortId}</Td>
                          <Td className="text-end tabular-nums">{nf(s.views)}</Td>
                          <Td className="text-end tabular-nums">{nf(s.shares)}</Td>
                          <Td className="text-end tabular-nums">{nf(s.summaryOpens)}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card title={L("Arama sorguları", "Search queries")} bodyClassName="flex flex-col gap-1.5">
                  {d.searches.length === 0 ? (
                    <p className="text-[0.875rem] text-text-2">
                      {L("Yeterli veri yok (k>=3).", "Not enough data (k>=3).")}
                    </p>
                  ) : (
                    d.searches.map((s) => (
                      <div key={s.query} className="flex items-center justify-between text-[0.875rem]">
                        <span className="truncate">{s.query}</span>
                        <span className="tabular-nums text-text-2">{s.count}</span>
                      </div>
                    ))
                  )}
                </Card>
                <RetentionCard q={ret} />
              </div>
            </div>
          );
        }}
      </Async>
    </>
  );
}

function RetentionCard({ q }: { q: ReturnType<typeof useAdminQuery<Retention>> }) {
  const L = useL();
  const rows = useMemo(() => q.data?.retention ?? [], [q.data]);
  return (
    <Card
      title={L("Geri dönüş (cihaz profili)", "Retention (device profile)")}
      bodyClassName="flex flex-col gap-2"
    >
      {rows.map((r) => (
        <div key={r.day} className="flex items-center justify-between text-[0.875rem]">
          <span>D{r.day}</span>
          <span className={cn("tabular-nums", r.rate === null && "text-text-3")}>
            {r.rate === null ? "-" : `${Math.round(r.rate * 100)}%`}{" "}
            <span className="text-text-3">
              ({r.returned}/{r.cohort})
            </span>
          </span>
        </div>
      ))}
      {q.data?.note ? <p className="text-[0.8125rem] text-text-3">{q.data.note}</p> : null}
    </Card>
  );
}
