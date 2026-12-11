"use client";

import { Radio } from "lucide-react";
import Link from "next/link";
import { useAdminQuery } from "../client";
import { fmtRel } from "../format";
import { useL, useLang, useNow } from "../runtime";
import { Async, Card, EmptyBox, Stat, Warn } from "../ui";

export interface Freshness {
  generatedAt: string;
  silentSources: number;
  systemic: boolean;
  images: {
    articles7d: number;
    withImage: number;
    coveragePct: number | null;
    worstSources: { sourceId: string; name: string; coveragePct: number; articles7d: number }[];
  };
  ingestLag: { sample: number; medianMin: number | null; p95Min: number | null };
  sources: {
    sourceId: string;
    name: string;
    medianGapHours: number | null;
    lastPublishedAt: string | null;
    silentHours: number | null;
    thresholdHours: number | null;
    silent: boolean;
  }[];
}

const mins = (n: number | null, L: (tr: string, en: string) => string) =>
  n == null ? "-" : n < 90 ? `${Math.round(n)} ${L("dk", "min")}` : `${(n / 60).toFixed(1)} ${L("sa", "h")}`;

/** G32 / G37 / G18: which sources went quiet, how many stories have a photo, how late we are behind the publishers. */
export function FreshnessCard() {
  const L = useL();
  const { lang } = useLang();
  const now = useNow();
  const q = useAdminQuery<Freshness>(["freshness"], "freshness", { refetchMs: 60_000 });
  return (
    <Async q={q} rows={3}>
      {(f) => {
        const silentAll = f.sources
          .filter((s) => s.silent)
          .sort(
            (a, b) =>
              (b.silentHours ?? 0) / (b.thresholdHours || 1) - (a.silentHours ?? 0) / (a.thresholdHours || 1),
          );
        const silent = silentAll.slice(0, 8);
        const extra = silentAll.length - silent.length;
        return (
          <section className="flex flex-col gap-4" aria-labelledby="fresh-title">
            <h2 id="fresh-title" className="ada-t-h3 inline-flex items-center gap-2">
              <Radio aria-hidden className="size-4" />
              {L("Haber akışı", "News flow")}
            </h2>
            {f.systemic ? (
              <Warn tone="bad">
                <strong>
                  {L(
                    `${f.silentSources} kaynağın çoğu aynı anda sustu.`,
                    `Most sources went quiet at the same time (${f.silentSources}).`,
                  )}
                </strong>{" "}
                {L(
                  "Tek tek yayıncı değil, toplama hattı sorunlu olabilir: ingest çalışıyor mu, ağ bağlantısı var mı?",
                  "Likely the collection pipeline rather than the publishers: is ingest running, is the network up?",
                )}
              </Warn>
            ) : silentAll.length > 0 ? (
              <Warn tone="bad">
                <strong>
                  {L(
                    `${silentAll.length} kaynak alışılmadık şekilde sessiz.`,
                    `${silentAll.length} source(s) unusually quiet.`,
                  )}
                </strong>{" "}
                {L(
                  "Kendi yayın ritminin 3 katından uzun süredir yeni haber yok.",
                  "No new story for more than 3x their usual rhythm.",
                )}{" "}
                <Link href="/admin/sources" className="font-semibold underline">
                  {L("Kaynaklar", "Sources")}
                </Link>
              </Warn>
            ) : null}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label={L("Ortanca gecikme", "Median lag")}
                value={mins(f.ingestLag.medianMin, L)}
                sub={L(
                  `yayından bize; en kötü %5: ${mins(f.ingestLag.p95Min, L)}`,
                  `publisher to us; worst 5%: ${mins(f.ingestLag.p95Min, L)}`,
                )}
                tone={f.ingestLag.medianMin == null ? undefined : f.ingestLag.medianMin > 30 ? "warn" : "ok"}
              />
              <Stat
                label={L("Fotoğraflı haber (7 gün)", "Stories with a photo (7 d)")}
                value={f.images.coveragePct == null ? "-" : `%${f.images.coveragePct}`}
                sub={L(
                  `${f.images.withImage}/${f.images.articles7d} haber`,
                  `${f.images.withImage}/${f.images.articles7d} items`,
                )}
                tone={f.images.coveragePct == null ? undefined : f.images.coveragePct < 60 ? "warn" : "ok"}
              />
              <Stat
                label={L("Sessiz kaynak", "Silent sources")}
                value={f.silentSources}
                tone={f.silentSources > 0 ? "bad" : "ok"}
              />
              <Stat
                label={L("Ölçülen örnek", "Lag sample")}
                value={f.ingestLag.sample}
                sub={L("son 24 saat", "last 24 h")}
              />
            </div>
            {(!f.systemic && silent.length > 0) || f.images.worstSources.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card title={L("Sessiz kalanlar", "Gone quiet")}>
                  {f.systemic ? (
                    <EmptyBox
                      title={L(
                        "Liste gizlendi: sorun tek tek kaynaklarda değil.",
                        "List hidden: the problem is not in single sources.",
                      )}
                    />
                  ) : silent.length === 0 ? (
                    <EmptyBox title={L("Hepsi ritminde.", "All on their usual rhythm.")} />
                  ) : (
                    <ul className="flex flex-col divide-y divide-border">
                      {silent.map((s) => (
                        <li key={s.sourceId} className="flex items-baseline justify-between gap-3 py-2.5">
                          <span className="min-w-0 truncate font-semibold">{s.name}</span>
                          <span className="shrink-0 text-[0.875rem] text-text-2">
                            {fmtRel(s.lastPublishedAt, now, lang)}
                            {s.medianGapHours == null || s.medianGapHours < 0.1
                              ? ""
                              : ` · ${L("normalde", "usually")} ${s.medianGapHours} ${L("sa arayla", "h apart")}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {extra > 0 && !f.systemic ? (
                    <p className="mt-2 text-[0.8125rem] text-text-2">
                      {L(`ve ${extra} kaynak daha`, `and ${extra} more`)}
                    </p>
                  ) : null}
                </Card>
                <Card title={L("Fotoğrafı en az olan kaynaklar", "Sources with the fewest photos")}>
                  {f.images.worstSources.length === 0 ? (
                    <EmptyBox title={L("Yeterli veri yok.", "Not enough data yet.")} />
                  ) : (
                    <ul className="flex flex-col divide-y divide-border">
                      {f.images.worstSources.map((s) => (
                        <li key={s.sourceId} className="flex items-baseline justify-between gap-3 py-2.5">
                          <span className="min-w-0 truncate font-semibold">{s.name}</span>
                          <span className="shrink-0 text-[0.875rem] tabular-nums text-text-2">
                            %{s.coveragePct} · {s.articles7d} {L("haber", "items")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            ) : null}
          </section>
        );
      }}
    </Async>
  );
}
