"use client";

import { Activity, Bot, Database, Gavel, Server, Vote } from "lucide-react";
import Link from "next/link";
import { useAdminQuery } from "../client";
import { fmtBytes, fmtNum, fmtRel } from "../format";
import { useL, useLang, useNow } from "../runtime";
import {
  Async,
  Badge,
  Card,
  EmptyBox,
  Meter,
  PageHeader,
  Stat,
  Table,
  Td,
  Th,
  type Tone,
  Tr,
  Warn,
} from "../ui";
import { FreshnessCard } from "./FreshnessCard";

interface PerSource {
  sourceId: string;
  name: string;
  enabled: boolean;
  status: string;
  consecutiveFailures: number;
  lastSuccessAt: string | null;
  lastItemAt: string | null;
  lastError: string | null;
  stale: boolean;
  suggestDisable: boolean;
  reasons: string[];
  lastRun: { status: string; at: string; error: string | null; itemsNew: number } | null;
}
export interface Health {
  generatedAt: string;
  election: { enabled: boolean; env: boolean; setting: boolean; banner: string | null };
  ingest: {
    sources: number;
    enabled: number;
    failing: number;
    stale: number;
    suggestDisable: number;
    perSource: PerSource[];
  };
  ai: {
    day: string;
    calls: number;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    budgetUsd: number;
    budgetUsedPct: number;
    hasApiKey: boolean;
  };
  services: {
    snapshots: {
      kind: string;
      key: string;
      source: string;
      fetchedAt: string;
      failures: number;
      lastError: string | null;
      stale: boolean;
    }[];
    failing: number;
    stale: number;
  };
  db: { sizeBytes?: number | null; tableCounts: Record<string, number> };
  queues: {
    social: Record<string, number>;
    digests: Record<string, number>;
    takedowns: Record<string, number>;
    openTakedowns: number;
    takedownsOverdue: number;
    reportsUnhandled: number;
  };
  activity: { name: string; lastAt: string | null }[];
  jobs: {
    owner: string;
    name: string;
    schedule: string;
    running: boolean;
    nextRunAt: string | null;
    lastRunAt: string | null;
    lastOk: boolean | null;
    lastError: string | null;
    runs: number;
    failures: number;
  }[];
}

export const statusTone = (s: string): Tone =>
  s === "active"
    ? "ok"
    : s === "paused" || s === "degraded"
      ? "warn"
      : s === "blocked" || s === "failing" || s === "disabled"
        ? "bad"
        : "mute";

function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <Badge tone={tone}>{children}</Badge>;
}

export function Dashboard() {
  const L = useL();
  const { lang } = useLang();
  const now = useNow();
  const q = useAdminQuery<Health>(["health"], "health", { refetchMs: 30_000 });

  return (
    <>
      <PageHeader
        title={L("Panel", "Dashboard")}
        subtitle={L(
          "Kaynak sağlığı, zamanlayıcı, yapay zekâ bütçesi ve kuyruklar tek bakışta.",
          "Source health, scheduler, AI budget and queues at a glance.",
        )}
      />
      <Async q={q} rows={6}>
        {(h) => {
          const bad = h.ingest.perSource.filter(
            (s) => s.enabled && (s.consecutiveFailures > 0 || s.stale || s.status !== "active"),
          );
          return (
            <div className="flex flex-col gap-5">
              {h.election.enabled ? (
                <Warn tone="bad">
                  <strong>{L("Seçim modu açık.", "Election mode is on.")}</strong>{" "}
                  {L(
                    "Siyasi içerikte yapay zekâ metni gizlenir.",
                    "AI text on political content is withheld.",
                  )}{" "}
                  <Link href="/admin/settings" className="font-semibold underline">
                    {L("Ayarlar", "Settings")}
                  </Link>
                </Warn>
              ) : null}
              {h.queues.takedownsOverdue > 0 ? (
                <Warn tone="bad">
                  {L(
                    `${h.queues.takedownsOverdue} başvuru 24 saatlik süreyi aştı.`,
                    `${h.queues.takedownsOverdue} takedown request(s) passed the 24 h SLA.`,
                  )}{" "}
                  <Link href="/admin/takedowns" className="font-semibold underline">
                    {L("Kuyruğa git", "Open queue")}
                  </Link>
                </Warn>
              ) : null}

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat
                  label={L("Aktif kaynak", "Active sources")}
                  value={`${h.ingest.enabled}/${h.ingest.sources}`}
                  sub={L(
                    `${h.ingest.failing} hatalı, ${h.ingest.stale} bayat`,
                    `${h.ingest.failing} failing, ${h.ingest.stale} stale`,
                  )}
                  tone={h.ingest.failing > 0 ? "warn" : "ok"}
                />
                <Stat
                  label={L("Açık başvuru", "Open takedowns")}
                  value={h.queues.openTakedowns}
                  sub={L(`${h.queues.takedownsOverdue} gecikmiş`, `${h.queues.takedownsOverdue} overdue`)}
                  tone={h.queues.takedownsOverdue > 0 ? "bad" : h.queues.openTakedowns > 0 ? "warn" : "ok"}
                />
                <Stat
                  label={L("İncelenecek bildirim", "Unhandled reports")}
                  value={h.queues.reportsUnhandled}
                  tone={h.queues.reportsUnhandled > 0 ? "warn" : "ok"}
                />
                <Stat
                  label={L("Servis anlık görüntüsü", "Service snapshots")}
                  value={h.services.snapshots.length}
                  sub={L(
                    `${h.services.failing} hatalı, ${h.services.stale} bayat`,
                    `${h.services.failing} failing, ${h.services.stale} stale`,
                  )}
                  tone={h.services.failing > 0 ? "warn" : "ok"}
                />
              </div>

              <FreshnessCard />

              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
                <Card
                  title={
                    <span className="inline-flex items-center gap-2">
                      <Bot className="size-4" aria-hidden />
                      {L("Yapay zekâ kullanımı", "AI usage vs budget")}
                    </span>
                  }
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="ada-t-number tabular-nums">${h.ai.costUsd.toFixed(2)}</span>
                      <span className="text-[0.8125rem] text-text-2">
                        / ${h.ai.budgetUsd.toFixed(2)} ({h.ai.day})
                      </span>
                    </div>
                    <Meter pct={h.ai.budgetUsedPct} />
                    <dl className="grid grid-cols-3 gap-2 text-[0.8125rem] text-text-2">
                      <div>
                        <dt>{L("Çağrı", "Calls")}</dt>
                        <dd className="text-[0.9375rem] font-semibold text-text-1 tabular-nums">
                          {fmtNum(h.ai.calls, lang)}
                        </dd>
                      </div>
                      <div>
                        <dt>{L("Girdi tok.", "Tokens in")}</dt>
                        <dd className="text-[0.9375rem] font-semibold text-text-1 tabular-nums">
                          {fmtNum(h.ai.tokensIn, lang)}
                        </dd>
                      </div>
                      <div>
                        <dt>{L("Çıktı tok.", "Tokens out")}</dt>
                        <dd className="text-[0.9375rem] font-semibold text-text-1 tabular-nums">
                          {fmtNum(h.ai.tokensOut, lang)}
                        </dd>
                      </div>
                    </dl>
                    {!h.ai.hasApiKey ? (
                      <Warn tone="warn">
                        {L(
                          "API anahtarı tanımlı değil: yapay zekâ metni üretilmez.",
                          "No API key set: no AI text is generated.",
                        )}
                      </Warn>
                    ) : null}
                  </div>
                </Card>

                <Card
                  title={
                    <span className="inline-flex items-center gap-2">
                      <Gavel className="size-4" aria-hidden />
                      {L("Kuyruklar", "Queues")}
                    </span>
                  }
                >
                  <QueueList title={L("Sosyal", "Social")} data={h.queues.social} />
                  <QueueList title={L("Özet", "Digests")} data={h.queues.digests} />
                  <QueueList title={L("Başvurular", "Takedowns")} data={h.queues.takedowns} />
                </Card>

                <Card
                  title={
                    <span className="inline-flex items-center gap-2">
                      <Activity className="size-4" aria-hidden />
                      {L("Zamanlayıcı", "Scheduler")}
                    </span>
                  }
                >
                  <ul className="flex flex-col gap-2 text-[0.875rem]">
                    {h.activity.map((a) => (
                      <li key={a.name} className="flex items-center justify-between gap-2">
                        <span className="font-medium">{a.name}</span>
                        <span className="text-text-2">
                          {a.lastAt ? fmtRel(a.lastAt, now, lang) : L("hiç çalışmadı", "never ran")}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {h.jobs.length ? (
                    <details className="group mt-3 border-t border-border pt-3 text-[0.8125rem]">
                      <summary className="ada-press flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-brand-soft-text">
                        {L(`Tüm işler (${h.jobs.length})`, `All jobs (${h.jobs.length})`)}
                        <span aria-hidden className="text-text-3 transition-transform group-open:rotate-180">
                          ⌄
                        </span>
                      </summary>
                      <ul className="flex flex-col gap-1.5">
                        {h.jobs.map((j) => (
                          <li
                            key={`${j.owner}-${j.name}`}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="min-w-0 truncate">{j.name}</span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              {j.running ? <Chip tone="info">{L("çalışıyor", "running")}</Chip> : null}
                              {j.lastOk === false ? (
                                <Chip tone="bad">{L("hata", "error")}</Chip>
                              ) : j.lastOk ? (
                                <Chip tone="ok">ok</Chip>
                              ) : null}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </Card>
              </div>

              <Card
                title={
                  <span className="inline-flex items-center gap-2">
                    <Server className="size-4" aria-hidden />
                    {L("Kaynak sağlığı", "Ingest health per source")}
                  </span>
                }
                actions={
                  <Link
                    href="/admin/sources"
                    className="text-[0.875rem] font-semibold text-brand-soft-text hover:underline"
                  >
                    {L("Tüm kaynaklar", "All sources")}
                  </Link>
                }
                bodyClassName="p-0"
              >
                {bad.length === 0 ? (
                  <div className="p-4">
                    <EmptyBox
                      title={L("Tüm aktif kaynaklar sağlıklı", "All enabled sources are healthy")}
                      hint={L(
                        `${h.ingest.enabled} kaynak izleniyor.`,
                        `${h.ingest.enabled} sources monitored.`,
                      )}
                    />
                  </div>
                ) : (
                  <Table className="rounded-none border-0">
                    <thead>
                      <tr>
                        <Th>{L("Kaynak", "Source")}</Th>
                        <Th>{L("Durum", "Status")}</Th>
                        <Th>{L("Ardışık hata", "Failures")}</Th>
                        <Th>{L("Son başarı", "Last success")}</Th>
                        <Th>{L("Son hata", "Last error")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {bad.map((s) => (
                        <Tr key={s.sourceId}>
                          <Td>
                            <Link
                              href={`/admin/sources?q=${encodeURIComponent(s.sourceId)}`}
                              className="font-semibold hover:underline"
                            >
                              {s.name}
                            </Link>
                          </Td>
                          <Td>
                            <span className="flex flex-wrap gap-1">
                              <Chip tone={statusTone(s.status)}>{s.status}</Chip>
                              {s.stale ? <Chip tone="warn">{L("bayat", "stale")}</Chip> : null}
                              {s.suggestDisable ? (
                                <Chip tone="bad">{L("kapatılması önerilir", "suggest disable")}</Chip>
                              ) : null}
                            </span>
                          </Td>
                          <Td className="tabular-nums">{s.consecutiveFailures}</Td>
                          <Td>{fmtRel(s.lastSuccessAt, now, lang)}</Td>
                          <Td className="max-w-[28ch] truncate text-text-2">{s.lastError ?? "-"}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card
                  title={
                    <span className="inline-flex items-center gap-2">
                      <Vote className="size-4" aria-hidden />
                      {L("Seçim modu", "Election mode")}
                    </span>
                  }
                >
                  <div className="flex items-center justify-between gap-3">
                    <Chip tone={h.election.enabled ? "bad" : "mute"}>
                      {h.election.enabled ? L("AÇIK", "ON") : L("kapalı", "off")}
                    </Chip>
                    <span className="text-[0.8125rem] text-text-2">
                      env: {String(h.election.env)} · {L("ayar", "setting")}: {String(h.election.setting)}
                    </span>
                    <Link
                      href="/admin/settings"
                      className="text-[0.875rem] font-semibold text-brand-soft-text hover:underline"
                    >
                      {L("Yönet", "Manage")}
                    </Link>
                  </div>
                </Card>
                <Card
                  title={
                    <span className="inline-flex items-center gap-2">
                      <Database className="size-4" aria-hidden />
                      {L("Veritabanı", "Database")}
                    </span>
                  }
                >
                  <p className="text-[0.875rem] text-text-2">
                    {h.db.sizeBytes ? fmtBytes(h.db.sizeBytes) : "-"} ·{" "}
                    {fmtNum(h.db.tableCounts.stories, lang)} {L("haber", "stories")} ·{" "}
                    {fmtNum(h.db.tableCounts.articles, lang)} {L("makale", "articles")} ·{" "}
                    {fmtNum(h.db.tableCounts.ai_outputs, lang)} {L("yapay zekâ çıktısı", "AI outputs")}
                  </p>
                </Card>
              </div>
            </div>
          );
        }}
      </Async>
    </>
  );
}

function QueueList({ title, data }: { title: string; data: Record<string, number> }) {
  const L = useL();
  const e = Object.entries(data);
  return (
    <div className="mb-3 last:mb-0">
      <div className="ada-t-label-sm mb-1 text-text-3">{title}</div>
      {e.length === 0 ? (
        <p className="text-[0.8125rem] text-text-3">{L("boş", "empty")}</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {e.map(([k, n]) => (
            <Badge
              key={k}
              tone={
                k === "failed" || k === "blocked"
                  ? "bad"
                  : k === "pending" || k === "received"
                    ? "warn"
                    : "mute"
              }
            >
              {k} {n}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
