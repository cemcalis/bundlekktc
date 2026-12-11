"use client";

import { Bot } from "lucide-react";
import { useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { fmtRel } from "../format";
import { useL, useLang, useNow, useToasts } from "../runtime";
import { Async, Badge, Card, ConfirmDialog, EmptyBox, Mono, Stat, Toggle, Warn } from "../ui";

export interface AiStatus {
  mode: string;
  paused: boolean;
  defaultOn: boolean;
  defaultOnEnv: boolean;
  optOut: string[];
  runtime: {
    provider: string;
    model: string;
    fastModel: string | null;
    breaker: "closed" | "open" | "half-open";
    breakerUntil: string | null;
    queued: number;
    running: number;
    calls: number;
    failures: number;
    avgLatencyMs: number | null;
    p95LatencyMs: number | null;
    avgTokPerSec: number | null;
    lastError: string | null;
    lastErrorAt: string | null;
    lastOkAt: string | null;
  } | null;
  config: {
    baseUrl: string;
    api: string;
    model: string;
    fastModel: string | null;
    verify: string;
    hourlyBudgetSec: number;
  };
  queue: { pending: number; busyMinutesLastHour: number; hourlyBudgetMinutes: number };
  last24h: {
    ok: number;
    extractive: number;
    refused: number;
    passRate: number | null;
    avgLatencyMs: number | null;
    byGate: Record<string, number>;
  };
  eligibleSources: {
    total: number;
    defaultOn: number;
    restricted: { id: string; name: string; reason: string }[];
  };
}

const REASON: Record<string, [string, string]> = {
  "link-only": ["yalnızca bağlantı", "link-only"],
  reservation: ["yayıncı çekincesi (TDM / Content-Signal)", "publisher reservation (TDM / Content-Signal)"],
  "no-snippet": ["özet izni yok", "no snippet allowed"],
  "bot-challenged": ["bot koruması", "bot challenge"],
  "taken-down": ["kaldırıldı", "taken down"],
  "opted-out": ["editör kapattı", "opted out by editor"],
};

const secs = (ms: number | null) => (ms == null ? "-" : `${(ms / 1000).toFixed(1)} s`);

/** Free local AI: provider, model, queue, 24 h gate pass rate, latency, last error, owner default and pause switch. */
export function AiStatusCard() {
  const L = useL();
  const { lang } = useLang();
  const now = useNow();
  const toast = useToasts();
  const q = useAdminQuery<AiStatus>(["ai-status"], "ai/status", { refetchMs: 15_000 });
  const [confirmDefault, setConfirmDefault] = useState<boolean | null>(null);
  const done = () => toast.ok(L("Kaydedildi", "Saved"));
  const pause = useAdminMutation((paused: boolean) => adminFetch<AiStatus>("PUT", "ai/pause", { paused }), {
    invalidate: [["ai-status"]],
    onDone: done,
    onFail: (e) => toast.fail(e.message),
  });
  const setDefault = useAdminMutation(
    (v: { enabled: boolean; reason: string }) =>
      adminFetch<AiStatus>("PUT", "ai/default", {
        enabled: v.enabled,
        ...(v.reason ? { reason: v.reason } : {}),
      }),
    {
      invalidate: [["ai-status"]],
      onDone: () => {
        done();
        setConfirmDefault(null);
      },
      onFail: (e) => toast.fail(e.message),
    },
  );

  return (
    <>
      <Card
        title={
          <span className="inline-flex items-center gap-2">
            <Bot className="size-4" aria-hidden />
            {L("Yapay zekâ (ücretsiz yerel model)", "AI (free local model)")}
          </span>
        }
      >
        <Async q={q} rows={3}>
          {(s) => {
            const rt = s.runtime;
            const down = rt && rt.breaker !== "closed";
            return (
              <div className="flex flex-col gap-4">
                {s.paused ? (
                  <Warn tone="warn">
                    {L(
                      "Yapay zekâ duraklatıldı: haberler özetleyici (extractive) metinle gösteriliyor.",
                      "AI is paused: stories are served with extractive text.",
                    )}
                  </Warn>
                ) : null}
                {down ? (
                  <Warn tone="bad">
                    <strong>{L("Model sunucusuna ulaşılamıyor.", "Model server unreachable.")}</strong>{" "}
                    {L(
                      "Devre kesici açık; metinler kısa süre extractive olarak sunulur, sunucu dönünce otomatik devam eder.",
                      "The circuit breaker is open; stories fall back to extractive text and resume automatically.",
                    )}
                    {rt.lastError ? <Mono>{rt.lastError}</Mono> : null}
                  </Warn>
                ) : null}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Stat
                    label={L("Sağlayıcı / model", "Provider / model")}
                    value={
                      <span className="text-[1rem]">
                        {s.mode === "extractive" ? "extractive" : (rt?.model ?? s.config.model)}
                      </span>
                    }
                    sub={`${s.mode}${rt?.fastModel ? ` · ${L("yedek", "fallback")} ${rt.fastModel}` : ""}`}
                    tone={s.mode === "extractive" ? "warn" : down ? "bad" : "ok"}
                  />
                  <Stat
                    label={L("Kuyruk", "Queue")}
                    value={s.queue.pending}
                    sub={L(
                      `bekleyen haber · çalışan ${rt?.running ?? 0}, sırada ${rt?.queued ?? 0}`,
                      `stories waiting · running ${rt?.running ?? 0}, queued ${rt?.queued ?? 0}`,
                    )}
                  />
                  <Stat
                    label={L("Kapı geçiş oranı (24 sa)", "Gate pass rate (24 h)")}
                    value={s.last24h.passRate == null ? "-" : `%${Math.round(s.last24h.passRate * 100)}`}
                    sub={L(
                      `${s.last24h.ok} yapay zekâ · ${s.last24h.extractive} extractive`,
                      `${s.last24h.ok} AI · ${s.last24h.extractive} extractive`,
                    )}
                    tone={s.last24h.passRate == null ? undefined : s.last24h.passRate < 0.6 ? "warn" : "ok"}
                  />
                  <Stat
                    label={L("Ortalama gecikme", "Avg latency")}
                    value={secs(rt?.avgLatencyMs ?? s.last24h.avgLatencyMs)}
                    sub={`${rt?.avgTokPerSec ?? "-"} tok/s · p95 ${secs(rt?.p95LatencyMs ?? null)}`}
                  />
                </div>
                <div className="flex flex-wrap gap-2 text-[0.8125rem]">
                  <Badge>{s.config.baseUrl}</Badge>
                  <Badge>{s.config.api}</Badge>
                  <Badge>
                    {L("saatlik bütçe", "hourly budget")}: {s.queue.busyMinutesLastHour}/
                    {s.queue.hourlyBudgetMinutes} {L("dk", "min")}
                  </Badge>
                  <Badge>verify: {s.config.verify}</Badge>
                  {rt?.lastOkAt ? (
                    <Badge tone="ok">
                      {L("son başarılı çağrı", "last ok call")}: {fmtRel(rt.lastOkAt, now, lang)}
                    </Badge>
                  ) : null}
                  {Object.entries(s.last24h.byGate).map(([g, n]) => (
                    <Badge key={g} tone="mute">
                      {g}: {n}
                    </Badge>
                  ))}
                </div>
                {rt?.lastError && !down ? (
                  <p className="text-[0.8125rem] text-text-2">
                    {L("Son hata", "Last error")} ({fmtRel(rt.lastErrorAt, now, lang)}):{" "}
                    <Mono>{rt.lastError}</Mono>
                  </p>
                ) : null}

                <div className="flex items-center justify-between gap-4 border-t border-border pt-3">
                  <div>
                    <div className="text-[0.9375rem] font-medium">
                      {L("Yapay zekâyı duraklat", "Pause AI")}
                    </div>
                    <div className="text-[0.8125rem] text-text-2">
                      {L(
                        "Tüm model çağrılarını durdurur; haberler yayında kalır, özetleyici metin gösterilir.",
                        "Stops every model call; stories stay live with extractive text.",
                      )}
                    </div>
                  </div>
                  <Toggle
                    checked={s.paused}
                    onChange={(v) => pause.mutate(v)}
                    label={L("Yapay zekâyı duraklat", "Pause AI")}
                    busy={pause.isPending}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 border-t border-border pt-3">
                  <div>
                    <div className="text-[0.9375rem] font-medium">
                      {L(
                        "Varsayılan: izin veren kaynaklarda yapay zekâ açık",
                        "Default: AI on for sources that allow it",
                      )}
                    </div>
                    <div className="text-[0.8125rem] text-text-2">
                      {L(
                        `${s.eligibleSources.defaultOn}/${s.eligibleSources.total} kaynak kapsanıyor. Yalnızca-bağlantı, yayıncı çekincesi olan, kaldırılan ve tek tek kapatılan kaynaklar her zaman kapalı kalır.`,
                        `${s.eligibleSources.defaultOn}/${s.eligibleSources.total} sources covered. Link-only, reserved, taken-down and individually opted-out sources always stay off.`,
                      )}
                    </div>
                  </div>
                  <Toggle
                    checked={s.defaultOn}
                    onChange={(v) => setConfirmDefault(v)}
                    label={L("Varsayılan yapay zekâ", "Default AI")}
                    busy={setDefault.isPending}
                  />
                </div>
                {s.eligibleSources.restricted.length > 0 ? (
                  <details className="text-[0.8125rem] text-text-2">
                    <summary className="cursor-pointer font-medium">
                      {L(
                        `Her zaman kapalı kaynaklar (${s.eligibleSources.restricted.length})`,
                        `Always-off sources (${s.eligibleSources.restricted.length})`,
                      )}
                    </summary>
                    <ul className="mt-2 flex flex-col gap-1">
                      {s.eligibleSources.restricted.map((r) => (
                        <li key={r.id}>
                          <span className="font-semibold">{r.name}</span> ·{" "}
                          {(REASON[r.reason] ?? [r.reason, r.reason])[lang === "tr" ? 0 : 1]}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <EmptyBox title={L("Kısıtlı kaynak yok.", "No restricted sources.")} />
                )}
              </div>
            );
          }}
        </Async>
      </Card>
      <ConfirmDialog
        open={confirmDefault !== null}
        onOpenChange={(o) => !o && setConfirmDefault(null)}
        title={
          confirmDefault
            ? L("Varsayılan yapay zekâyı aç", "Turn default AI on")
            : L("Varsayılan yapay zekâyı kapat", "Turn default AI off")
        }
        body={
          confirmDefault
            ? L(
                "İzin veren tüm kaynakların haberleri yerel modelle özetlenir (başlık + kısa özet; yayıncı bağlantısı korunur).",
                "Stories of every source that allows it are summarised by the local model (headline + excerpt; publisher link kept).",
              )
            : L(
                "Kaynakların kayıtlı ayarlarına dönülür: AI açıkça izin verilmeyen kaynaklarda yeni özet üretilmez.",
                "Back to the stored per-source flags: no new AI text for sources without explicit AI permission.",
              )
        }
        confirmLabel={confirmDefault ? L("Aç", "Turn on") : L("Kapat", "Turn off")}
        tone="primary"
        reason={{}}
        busy={setDefault.isPending}
        onConfirm={(reason) =>
          confirmDefault !== null && setDefault.mutate({ enabled: confirmDefault, reason })
        }
      />
    </>
  );
}
