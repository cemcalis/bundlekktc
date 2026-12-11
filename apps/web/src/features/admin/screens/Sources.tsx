"use client";

import {
  Bot,
  CirclePause,
  CirclePlay,
  FlaskConical,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { fmtRel } from "../format";
import { useL, useLang, useNow, useToasts } from "../runtime";
import {
  Async,
  Badge,
  Btn,
  Card,
  ConfirmDialog,
  EmptyBox,
  Field,
  Input,
  Modal,
  PageHeader,
  SegTabs,
  Select,
  Table,
  Td,
  Th,
  Toggle,
  Tr,
  Warn,
} from "../ui";
import { statusTone } from "./Dashboard";

interface SourceRow {
  id: string;
  name: string;
  status: string;
  enabled: boolean;
  weight: number;
  reuse: string;
  aiProcessing: string;
  contentMode: string;
  feeds: number;
  health: {
    consecutiveFailures: number;
    lastSuccessAt: string | null;
    lastError: string | null;
    stale: boolean;
  };
}

const AI_REUSE = ["snippet+ai+link", "snippet+ai+social", "full-licensed"];
const hasAi = (reuse: string, ai: string) => AI_REUSE.includes(reuse) && ai !== "none";
const AI_ON = { reuse: "snippet+ai+link", aiProcessing: "excerpt" };
const AI_OFF = { reuse: "snippet+link", aiProcessing: "none" };

export function Sources() {
  const L = useL();
  const { lang } = useLang();
  const now = useNow();
  const toast = useToasts();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [filter, setFilter] = useState<"all" | "enabled" | "disabled" | "problems" | "ai">("all");
  const [detail, setDetail] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  const list = useAdminQuery<{ items: SourceRow[] }>(["sources"], "sources");

  const patch = useAdminMutation(
    ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      adminFetch<{ warnings?: string[] }>("PATCH", `sources/${id}`, body),
    {
      invalidate: [["sources"], ["health"]],
      onDone: (r) => toast.ok(r.warnings?.[0] ?? L("Kaydedildi", "Saved")),
      onFail: (e) => toast.fail(e.message),
    },
  );

  const rows = useMemo(() => {
    const items = list.data?.items ?? [];
    const n = q.trim().toLowerCase();
    return items.filter((s) => {
      if (n && !`${s.name} ${s.id}`.toLowerCase().includes(n)) return false;
      if (filter === "enabled") return s.enabled;
      if (filter === "disabled") return !s.enabled;
      if (filter === "ai") return hasAi(s.reuse, s.aiProcessing);
      if (filter === "problems")
        return s.enabled && (s.health.consecutiveFailures > 0 || s.health.stale || s.status !== "active");
      return true;
    });
  }, [list.data, q, filter]);

  return (
    <>
      <PageHeader
        title={L("Kaynaklar", "Sources")}
        subtitle={L(
          "Sağlık, lisans politikası ve yapay zekâ izni kaynak bazında yönetilir. Her değişiklik denetim günlüğüne yazılır.",
          "Health, license policy and AI permission per source. Every change is written to the audit log.",
        )}
        actions={
          <>
            <Btn icon={<Bot className="size-4" />} onClick={() => setBulk(true)}>
              {L("AI'yı aç", "Enable AI")}
            </Btn>
            <Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
              {L("Kaynak ekle", "Add source")}
            </Btn>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] max-w-sm flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-3"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={L("Kaynak ara", "Search sources")}
            placeholder={L("Kaynak ara…", "Search sources…")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="ps-9"
          />
        </div>
        <SegTabs
          label={L("Filtre", "Filter")}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: L("Hepsi", "All") },
            { value: "enabled", label: L("Açık", "Enabled") },
            { value: "disabled", label: L("Kapalı", "Disabled") },
            { value: "ai", label: "AI" },
            { value: "problems", label: L("Sorunlu", "Problems") },
          ]}
        />
      </div>

      <Async
        q={list}
        rows={8}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyBox title={L("Kaynak yok", "No sources")} />}
      >
        {() =>
          rows.length === 0 ? (
            <EmptyBox
              title={L("Eşleşen kaynak yok", "No matching sources")}
              hint={L("Aramayı ya da filtreyi değiştirin.", "Change the search or filter.")}
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{L("Kaynak", "Source")}</Th>
                  <Th>{L("Durum", "Status")}</Th>
                  <Th>{L("Lisans", "License")}</Th>
                  <Th>{L("AI'ya izin ver", "Allow AI")}</Th>
                  <Th>{L("Açık", "Enabled")}</Th>
                  <Th>{L("Son başarı", "Last success")}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const busy = patch.isPending && patch.variables?.id === s.id;
                  return (
                    <Tr key={s.id}>
                      <Td className="min-w-[180px]">
                        <div className="font-semibold">{s.name}</div>
                        <div className="text-[0.8125rem] text-text-3">
                          {s.id} · {s.feeds} {L("besleme", "feeds")}
                        </div>
                      </Td>
                      <Td>
                        <span className="flex flex-wrap gap-1">
                          <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                          {s.health.consecutiveFailures > 0 ? (
                            <Badge tone="bad">
                              {s.health.consecutiveFailures}x {L("hata", "fail")}
                            </Badge>
                          ) : null}
                          {s.health.stale ? <Badge tone="warn">{L("bayat", "stale")}</Badge> : null}
                        </span>
                      </Td>
                      <Td className="whitespace-nowrap text-[0.8125rem] text-text-2">
                        {s.reuse}
                        <div className="text-text-3">{s.contentMode}</div>
                      </Td>
                      <Td>
                        <Toggle
                          checked={hasAi(s.reuse, s.aiProcessing)}
                          onChange={(v) =>
                            patch.mutate({
                              id: s.id,
                              body: { license: v ? AI_ON : AI_OFF, reason: "list toggle" },
                            })
                          }
                          label={`${L("AI'ya izin ver", "Allow AI")}: ${s.name}`}
                          busy={busy}
                        />
                      </Td>
                      <Td>
                        <Toggle
                          checked={s.enabled}
                          onChange={(v) => patch.mutate({ id: s.id, body: { enabled: v } })}
                          label={`${L("Açık", "Enabled")}: ${s.name}`}
                          busy={busy}
                        />
                      </Td>
                      <Td className="whitespace-nowrap text-text-2">
                        {fmtRel(s.health.lastSuccessAt, now, lang)}
                      </Td>
                      <Td className="text-end">
                        <Btn
                          size="sm"
                          variant="ghost"
                          icon={<Settings2 className="size-4" />}
                          onClick={() => setDetail(s.id)}
                        >
                          {L("Ayrıntı", "Details")}
                        </Btn>
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          )
        }
      </Async>

      {detail ? <SourceDrawer id={detail} onClose={() => setDetail(null)} /> : null}
      <AddSourceDialog open={adding} onOpenChange={setAdding} />
      <BulkAiDialog open={bulk} onOpenChange={setBulk} />
    </>
  );
}

/* ------------------------------------------------------------------ detail drawer */

interface SourceDetail {
  source: {
    id: string;
    enabled: boolean;
    status: string;
    weight: number;
    pausedReason: string | null;
    lastError: string | null;
    feeds: {
      url: string;
      enabled: boolean;
      failCount: number;
      lastSuccessAt: string | null;
      config: { type: string; label?: string };
    }[];
    policy: { reasons: string[] };
    config: {
      name: string;
      homepage: string;
      license: {
        reuse: string;
        aiProcessing: string;
        socialImages: boolean;
        fullTextLicenseRef: string | null;
      };
      content: { mode: string; fetchArticleForAI: boolean; fullTextLicenseRef: string | null };
      images: { proxy: boolean; ogImage: boolean; social: boolean };
    };
  };
  runs: { status: string; at: string; items_new?: number; itemsNew?: number; error: string | null }[];
}

function SourceDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const L = useL();
  const { lang } = useLang();
  const now = useNow();
  const toast = useToasts();
  const d = useAdminQuery<SourceDetail>(["sources", id], `sources/${id}`);
  const [mode, setMode] = useState<string | null>(null);
  const [ref, setRef] = useState<string | null>(null);
  const [weight, setWeight] = useState<number | null>(null);
  const [pause, setPause] = useState(false);
  const [resume, setResume] = useState(false);

  const inv = [["sources"], ["health"]];
  const patch = useAdminMutation(
    (body: Record<string, unknown>) => adminFetch<{ warnings?: string[] }>("PATCH", `sources/${id}`, body),
    {
      invalidate: inv,
      onDone: (r) => toast.ok(r.warnings?.[0] ?? L("Kaydedildi", "Saved")),
      onFail: (e) => toast.fail(e.message),
    },
  );
  const act = useAdminMutation(
    ({ path, body }: { path: string; body?: unknown }) => adminFetch("POST", `sources/${id}/${path}`, body),
    {
      invalidate: inv,
      onDone: (_r, v) => toast.ok(v.path === "run" ? L("Çalıştırıldı", "Run finished") : L("Tamam", "Done")),
      onFail: (e) => toast.fail(e.message),
    },
  );

  const s = d.data?.source;
  const curRef = ref ?? s?.config.content.fullTextLicenseRef ?? s?.config.license.fullTextLicenseRef ?? "";
  const effMode = mode ?? s?.config.content.mode ?? "summary";
  const fullNeedsRef = effMode === "full" && curRef.trim().length < 3;
  const taken = s?.status === "taken_down";

  return (
    <Modal
      wide
      open
      onOpenChange={(o) => !o && onClose()}
      title={s?.config.name ?? id}
      description={s?.config.homepage}
      footer={<Btn onClick={onClose}>{L("Kapat", "Close")}</Btn>}
    >
      <Async q={d} rows={6}>
        {(data) => {
          const src = data.source;
          const c = src.config;
          const ai = hasAi(c.license.reuse, c.license.aiProcessing);
          return (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={statusTone(src.status)}>{src.status}</Badge>
                {src.pausedReason ? (
                  <span className="text-[0.8125rem] text-text-2">{src.pausedReason}</span>
                ) : null}
                {src.lastError ? (
                  <span className="text-[0.8125rem] text-breaking">{src.lastError}</span>
                ) : null}
                <span className="ms-auto flex flex-wrap gap-2">
                  <Btn
                    size="sm"
                    icon={<Play className="size-3.5" />}
                    loading={act.isPending && act.variables?.path === "run"}
                    onClick={() => act.mutate({ path: "run" })}
                  >
                    {L("Şimdi çalıştır", "Force run")}
                  </Btn>
                  <Btn
                    size="sm"
                    icon={<RefreshCw className="size-3.5" />}
                    loading={act.isPending && act.variables?.path === "refresh-policy"}
                    onClick={() => act.mutate({ path: "refresh-policy" })}
                  >
                    {L("Politikayı yenile", "Refresh policy")}
                  </Btn>
                  {src.status === "paused" || taken ? (
                    <Btn size="sm" icon={<CirclePlay className="size-3.5" />} onClick={() => setResume(true)}>
                      {L("Devam ettir", "Resume")}
                    </Btn>
                  ) : (
                    <Btn size="sm" icon={<CirclePause className="size-3.5" />} onClick={() => setPause(true)}>
                      {L("Duraklat", "Pause")}
                    </Btn>
                  )}
                </span>
              </div>

              <Card title={L("Politika anahtarları", "Policy switches")} bodyClassName="flex flex-col gap-3">
                <Row label={L("Kaynak açık", "Source enabled")}>
                  <Toggle
                    checked={src.enabled}
                    onChange={(v) => patch.mutate({ enabled: v })}
                    label={L("Kaynak açık", "Source enabled")}
                    busy={patch.isPending}
                  />
                </Row>
                <Row label={L("AI'ya izin ver", "Allow AI")} hint={src.policy.reasons.join(", ")}>
                  <Toggle
                    checked={ai}
                    onChange={(v) => patch.mutate({ license: v ? AI_ON : AI_OFF })}
                    label={L("AI'ya izin ver", "Allow AI")}
                    busy={patch.isPending}
                  />
                </Row>
                <Row label={L("Sosyal medyada görsel", "Social images")}>
                  <Toggle
                    checked={c.license.socialImages}
                    onChange={(v) => patch.mutate({ license: { socialImages: v }, images: { social: v } })}
                    label={L("Sosyal görsel", "Social images")}
                    busy={patch.isPending}
                  />
                </Row>
                <Row label={L("Görsel proxy", "Image proxy")}>
                  <Toggle
                    checked={c.images.proxy}
                    onChange={(v) => patch.mutate({ images: { proxy: v } })}
                    label="proxy"
                    busy={patch.isPending}
                  />
                </Row>
                <Row label="og:image">
                  <Toggle
                    checked={c.images.ogImage}
                    onChange={(v) => patch.mutate({ images: { ogImage: v } })}
                    label="og:image"
                    busy={patch.isPending}
                  />
                </Row>
                <Row label={L("AI için makale metnini çek", "Fetch article text for AI")}>
                  <Toggle
                    checked={c.content.fetchArticleForAI}
                    onChange={(v) => patch.mutate({ content: { fetchArticleForAI: v } })}
                    label="fetchArticleForAI"
                    busy={patch.isPending}
                  />
                </Row>
              </Card>

              <Card
                title={L("İçerik modu ve ağırlık", "Content mode and weight")}
                bodyClassName="grid grid-cols-1 gap-4 sm:grid-cols-2"
              >
                <Field label={L("İçerik modu", "Content mode")}>
                  {(fid) => (
                    <Select id={fid} value={effMode} onChange={(e) => setMode(e.target.value)}>
                      <option value="summary">summary</option>
                      <option value="synthesis">synthesis</option>
                      <option value="full">full ({L("tam metin", "full text")})</option>
                    </Select>
                  )}
                </Field>
                <Field label={`${L("Ağırlık", "Weight")}: ${(weight ?? src.weight).toFixed(2)}`}>
                  {(fid) => (
                    <input
                      id={fid}
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={weight ?? src.weight}
                      onChange={(e) => setWeight(Number(e.target.value))}
                      className="accent-brand"
                    />
                  )}
                </Field>
                {effMode === "full" ? (
                  <div className="flex flex-col gap-3 sm:col-span-2">
                    <Warn tone="bad">
                      <strong>
                        {L(
                          "TAM METİN: yayıncının yazılı lisansı gerekir.",
                          "FULL TEXT: requires the publisher's written license.",
                        )}
                      </strong>{" "}
                      {L(
                        "Tam makale yayınlamak telif ihlali olabilir. Lisans referansı kayda geçer ve denetim günlüğüne yazılır.",
                        "Republishing complete articles can infringe copyright. The license reference is kept on file and written to the audit log.",
                      )}
                    </Warn>
                    <Field label={L("Lisans referansı (zorunlu)", "License reference (required)")}>
                      {(fid) => (
                        <Input
                          id={fid}
                          value={curRef}
                          onChange={(e) => setRef(e.target.value)}
                          placeholder={L(
                            "Sözleşme no. / yazışma tarihi",
                            "Contract no. / correspondence date",
                          )}
                        />
                      )}
                    </Field>
                  </div>
                ) : null}
                <div className="sm:col-span-2">
                  <Btn
                    variant="primary"
                    loading={patch.isPending}
                    disabled={fullNeedsRef || (mode === null && weight === null && ref === null)}
                    onClick={() => {
                      const body: Record<string, unknown> = {};
                      if (weight !== null) body.weight = weight;
                      if (mode !== null || ref !== null)
                        body.content =
                          effMode === "full"
                            ? { mode: effMode, fullTextLicenseRef: curRef.trim() }
                            : { mode: effMode };
                      patch.mutate(body, {
                        onSuccess: () => {
                          setMode(null);
                          setWeight(null);
                          setRef(null);
                        },
                      });
                    }}
                  >
                    {L("Uygula", "Apply")}
                  </Btn>
                </div>
              </Card>

              <Card title={L("Beslemeler", "Feeds")} bodyClassName="p-0">
                <ul className="divide-y divide-border text-[0.875rem]">
                  {src.feeds.map((f) => (
                    <li key={f.url} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                      <span className="min-w-0 break-all">{f.url}</span>
                      <span className="flex items-center gap-1.5">
                        {f.failCount > 0 ? <Badge tone="bad">{f.failCount}x</Badge> : null}
                        {f.enabled ? null : <Badge tone="mute">{L("kapalı", "off")}</Badge>}
                        <Badge>{f.config.type}</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title={L("Son çalıştırmalar", "Recent runs")} bodyClassName="p-0">
                {data.runs.length === 0 ? (
                  <p className="p-4 text-[0.875rem] text-text-2">
                    {L("Henüz çalıştırma yok.", "No runs yet.")}
                  </p>
                ) : (
                  <ul className="divide-y divide-border text-[0.875rem]">
                    {data.runs.slice(0, 8).map((r) => (
                      <li key={r.at + r.status} className="flex items-center justify-between gap-2 px-4 py-2">
                        <span>{fmtRel(r.at, now, lang)}</span>
                        <Badge tone={r.status === "ok" ? "ok" : "bad"}>{r.status}</Badge>
                        <span className="text-text-2">+{r.items_new ?? r.itemsNew ?? 0}</span>
                        <span className="min-w-0 max-w-[30%] truncate text-breaking">{r.error}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          );
        }}
      </Async>
      <ConfirmDialog
        open={pause}
        onOpenChange={setPause}
        title={L("Kaynağı duraklat", "Pause source")}
        body={L("Bu kaynaktan yeni içerik alınmaz.", "No new content is ingested from this source.")}
        confirmLabel={L("Duraklat", "Pause")}
        tone="primary"
        reason={{ required: true }}
        busy={act.isPending}
        onConfirm={(reason) =>
          act.mutate({ path: "pause", body: { reason } }, { onSuccess: () => setPause(false) })
        }
      />
      <ConfirmDialog
        open={resume}
        onOpenChange={setResume}
        title={L("Kaynağı devam ettir", "Resume source")}
        body={
          taken
            ? L(
                "Kaynak bir kaldırma talebi altında. Devam ettirmek talebi kaldırır.",
                "This source is under a takedown. Resuming lifts it.",
              )
            : undefined
        }
        confirmLabel={L("Devam ettir", "Resume")}
        tone="primary"
        reason={{}}
        busy={act.isPending}
        onConfirm={(reason) =>
          act.mutate(
            { path: "resume", body: { liftTakedown: taken, ...(reason ? { reason } : {}) } },
            { onSuccess: () => setResume(false) },
          )
        }
      />
    </Modal>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[0.9375rem] font-medium">{label}</div>
        {hint ? <div className="truncate text-[0.8125rem] text-text-3">{hint}</div> : null}
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ add source */

interface Report {
  feedUrl: string;
  type: string;
  ok: boolean;
  httpStatus: number | null;
  items: number;
  newestAgeHours: number | null;
  imageShare: number;
  error: string | null;
  checks: { name: string; ok: boolean; detail: string; info?: boolean }[];
}
interface Discovery {
  proposal: {
    source: {
      id: string;
      name: string;
      homepage: string;
      license: { reuse: string; aiProcessing: string };
      content: { mode: string };
    };
    report: Report;
    notes: string[];
  } | null;
  errors: string[];
  tried: Report[];
}

function ReportView({ r }: { r: Report }) {
  const L = useL();
  return (
    <div className="rounded-md border border-border p-3 text-[0.875rem]">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={r.ok ? "ok" : "bad"}>{r.ok ? L("geçerli", "valid") : L("geçersiz", "invalid")}</Badge>
        <Badge>{r.type}</Badge>
        <span className="min-w-0 break-all text-text-2">{r.feedUrl}</span>
      </div>
      <p className="mt-2 text-text-2">
        {r.items} {L("öğe", "items")} ·{" "}
        {r.newestAgeHours === null ? "-" : `${Math.round(r.newestAgeHours)} ${L("sa önce", "h ago")}`} ·{" "}
        {L("görsel", "images")} {Math.round(r.imageShare * 100)}%
        {r.httpStatus ? ` · HTTP ${r.httpStatus}` : ""}
      </p>
      {r.error ? <p className="mt-1 text-breaking">{r.error}</p> : null}
      <ul className="mt-2 flex flex-col gap-0.5 text-[0.8125rem]">
        {r.checks.map((c) => (
          <li key={c.name} className={c.ok ? "text-text-2" : c.info ? "text-text-3" : "text-breaking"}>
            {c.ok ? "+" : c.info ? "·" : "x"} {c.name}: {c.detail}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AddSourceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const L = useL();
  const toast = useToasts();
  const [tab, setTab] = useState<"discover" | "test">("discover");
  const [url, setUrl] = useState("");
  const [ftype, setFtype] = useState("rss");
  const [result, setResult] = useState<Discovery | null>(null);
  const [tested, setTested] = useState<Report | null>(null);

  const discover = useAdminMutation(
    (u: string) => adminFetch<Discovery>("POST", "sources/discover", { url: u }),
    {
      onDone: setResult,
      onFail: (e) => toast.fail(e.message),
    },
  );
  const test = useAdminMutation(
    (v: { url: string; type: string }) =>
      adminFetch<Report>("POST", "sources/test-feed", { url: v.url, type: v.type }),
    { onDone: setTested, onFail: (e) => toast.fail(e.message) },
  );
  const add = useAdminMutation(
    (v: { enable: boolean }) =>
      adminFetch<{ id: string; aiEnabled: boolean; aiWithheld: string[] }>("POST", "sources", {
        url: url.trim(),
        enable: v.enable,
      }),
    {
      invalidate: [["sources"], ["health"]],
      onDone: (r) => {
        toast.ok(
          r.aiEnabled
            ? L(`${r.id} eklendi (AI açık)`, `${r.id} added (AI on)`)
            : L(
                `${r.id} eklendi. AI kapalı: ${r.aiWithheld.join(", ") || "-"}`,
                `${r.id} added. AI off: ${r.aiWithheld.join(", ") || "-"}`,
              ),
        );
        onOpenChange(false);
        setResult(null);
        setUrl("");
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  const p = result?.proposal;

  return (
    <Modal
      wide
      open={open}
      onOpenChange={onOpenChange}
      title={L("Kaynak ekle", "Add source")}
      description={L(
        "Adres yapıştırın: besleme otomatik keşfedilir, doğrulanır ve önizlenir; sonra açabilirsiniz.",
        "Paste a URL: the feed is auto-discovered, validated and previewed; then enable it.",
      )}
      footer={
        tab === "discover" && p ? (
          <>
            <Btn
              loading={add.isPending && add.variables?.enable === false}
              onClick={() => add.mutate({ enable: false })}
            >
              {L("Kapalı olarak kaydet", "Save disabled")}
            </Btn>
            <Btn
              variant="primary"
              disabled={!p.report.ok}
              loading={add.isPending && add.variables?.enable === true}
              onClick={() => add.mutate({ enable: true })}
            >
              {L("Etkinleştir", "Enable")}
            </Btn>
          </>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        <SegTabs
          label={L("Mod", "Mode")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "discover", label: L("Otomatik keşif", "Autodiscovery") },
            { value: "test", label: L("Besleme testi", "Test feed") },
          ]}
        />
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (tab === "discover") {
              setResult(null);
              discover.mutate(url.trim());
            } else {
              setTested(null);
              test.mutate({ url: url.trim(), type: ftype });
            }
          }}
        >
          <Field
            label={
              tab === "discover"
                ? L("Site veya besleme adresi", "Site or feed URL")
                : L("Besleme adresi", "Feed URL")
            }
            className="min-w-[220px] flex-1"
          >
            {(id) => (
              <Input
                id={id}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                inputMode="url"
                required
              />
            )}
          </Field>
          {tab === "test" ? (
            <Field label={L("Tür", "Type")}>
              {(id) => (
                <Select id={id} value={ftype} onChange={(e) => setFtype(e.target.value)}>
                  {["rss", "atom", "jsonfeed", "wp-json", "sitemap-news", "html"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          <Btn
            type="submit"
            variant="primary"
            icon={tab === "discover" ? <Search className="size-4" /> : <FlaskConical className="size-4" />}
            loading={discover.isPending || test.isPending}
            disabled={url.trim().length < 3}
          >
            {tab === "discover" ? L("Keşfet", "Discover") : L("Test et", "Test")}
          </Btn>
        </form>

        {tab === "discover" && result ? (
          p ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-md bg-bg-sunken p-3">
                <div className="font-semibold">{p.source.name}</div>
                <div className="text-[0.8125rem] text-text-2">
                  {p.source.id} · {p.source.homepage}
                </div>
                <div className="mt-1 text-[0.8125rem] text-text-2">
                  {L("Varsayılan lisans", "Default license")}: {p.source.license.reuse} /{" "}
                  {p.source.license.aiProcessing} · {p.source.content.mode}
                </div>
              </div>
              <ReportView r={p.report} />
              {p.notes.length ? <Warn tone="info">{p.notes.join(" · ")}</Warn> : null}
              <Warn tone="warn">
                {L(
                  "Etkinleştirmeden önce yayıncının robots/ToS durumunu gözden geçirin. robots ya da TDM işareti izin vermezse AI otomatik kapalı kalır.",
                  "Review the publisher's robots/ToS before enabling. AI stays off automatically when robots/TDM signals forbid it.",
                )}
              </Warn>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Warn tone="bad">
                {L("Geçerli bir besleme bulunamadı.", "No valid feed found.")} {result.errors.join(" · ")}
              </Warn>
              {result.tried.slice(0, 4).map((r) => (
                <ReportView key={r.feedUrl} r={r} />
              ))}
            </div>
          )
        ) : null}
        {tab === "test" && tested ? <ReportView r={tested} /> : null}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ bulk AI */

interface BulkReport {
  dryRun: boolean;
  total: number;
  enabled: { id: string; name: string; from: string; to: string }[];
  alreadyEnabled: { id: string; name: string }[];
  skipped: { id: string; name: string; reason: string; detail?: string }[];
}

function BulkAiDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const L = useL();
  const toast = useToasts();
  const [includeDisabled, setIncludeDisabled] = useState(false);
  const [applied, setApplied] = useState<BulkReport | null>(null);
  const [prev, setPrev] = useState<BulkReport | null>(null);
  const run = useAdminMutation(
    (v: { dryRun: boolean }) =>
      adminFetch<BulkReport>("POST", "sources/bulk/enable-ai", { dryRun: v.dryRun, includeDisabled }),
    {
      invalidate: [["sources"], ["health"]],
      onDone: (r) => {
        if (r.dryRun) setPrev(r);
        else {
          setApplied(r);
          toast.ok(L(`${r.enabled.length} kaynakta AI açıldı`, `AI enabled on ${r.enabled.length} sources`));
        }
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  const rep = applied ?? prev;
  const reasons = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of rep?.skipped ?? []) m.set(s.reason, [...(m.get(s.reason) ?? []), s.name]);
    return [...m.entries()];
  }, [rep]);
  const label = (r: string) =>
    (
      ({
        forbidden: L("Lisans yasak", "License forbids"),
        link_only: L("Yalnız başlık+bağlantı seçilmiş", "Headline+link only"),
        bot_challenged: L("Bot koruması / engelli", "Bot challenge / blocked"),
        disabled: L("Kaynak kapalı", "Source disabled"),
        robots_disallow: L("robots.txt izin vermiyor", "robots.txt disallows"),
        robots_unchecked: L("robots denetlenmemiş", "robots unchecked"),
        no_snippet: L("nosnippet işareti", "nosnippet signal"),
      }) as Record<string, string>
    )[r] ?? r;

  return (
    <Modal
      wide
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setApplied(null);
          setPrev(null);
        }
        onOpenChange(o);
      }}
      title={L("AI'yı aç (toplu)", "Enable AI (bulk)")}
      description={L(
        "Yayıncı ayrımı, robots/TDM işareti ya da kaldırma talebi olan kaynaklar atlanır; nedenleri aşağıda listelenir.",
        "Sources with a publisher reservation, robots/TDM signal or takedown are skipped; reasons are listed below.",
      )}
      footer={
        applied ? (
          <Btn variant="primary" onClick={() => onOpenChange(false)}>
            {L("Tamam", "Done")}
          </Btn>
        ) : (
          <>
            <Btn
              loading={run.isPending && run.variables?.dryRun === true}
              onClick={() => run.mutate({ dryRun: true })}
              icon={<FlaskConical className="size-4" />}
            >
              {L("Önizle (kuru çalıştırma)", "Preview (dry run)")}
            </Btn>
            <Btn
              variant="primary"
              disabled={!prev || prev.enabled.length === 0}
              loading={run.isPending && run.variables?.dryRun === false}
              onClick={() => run.mutate({ dryRun: false })}
            >
              {prev
                ? L(`${prev.enabled.length} kaynakta aç`, `Enable on ${prev.enabled.length}`)
                : L("Uygula", "Apply")}
            </Btn>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {!applied ? (
          <label className="flex items-center gap-2 text-[0.875rem]">
            <input
              type="checkbox"
              checked={includeDisabled}
              onChange={(e) => {
                setIncludeDisabled(e.target.checked);
                setPrev(null);
              }}
              className="size-4 accent-brand"
            />
            {L("Kapalı kaynakları da dahil et", "Include disabled sources")}
          </label>
        ) : null}
        {!rep ? (
          <EmptyBox
            title={L("Önce önizleyin", "Preview first")}
            hint={L(
              "Hiçbir şey uygulanmadan önce neyin değişeceğini görürsünüz.",
              "See what would change before anything is applied.",
            )}
          />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Mini
                label={applied ? L("Açıldı", "Enabled") : L("Açılacak", "Will enable")}
                value={rep.enabled.length}
                tone="ok"
              />
              <Mini label={L("Zaten açık", "Already on")} value={rep.alreadyEnabled.length} tone="mute" />
              <Mini label={L("Atlandı", "Skipped")} value={rep.skipped.length} tone="warn" />
            </div>
            {rep.enabled.length ? (
              <Card title={L("Açılacak kaynaklar", "Sources enabled")} bodyClassName="flex flex-wrap gap-1.5">
                {rep.enabled.map((e) => (
                  <Badge key={e.id} tone="ok">
                    {e.name}
                  </Badge>
                ))}
              </Card>
            ) : null}
            {reasons.length ? (
              <Card
                title={L("Atlanma nedenleri raporu", "Skipped-reasons report")}
                bodyClassName="flex flex-col gap-3"
              >
                {reasons.map(([r, names]) => (
                  <div key={r}>
                    <div className="mb-1 flex items-center gap-2 text-[0.875rem] font-semibold">
                      {label(r)} <Badge tone="warn">{names.length}</Badge>
                    </div>
                    <p className="text-[0.8125rem] text-text-2">{names.join(" · ")}</p>
                  </div>
                ))}
              </Card>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone: "ok" | "warn" | "mute" }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-md bg-bg-sunken p-3">
      <div className="ada-t-number tabular-nums">{value}</div>
      <Badge tone={tone}>{label}</Badge>
    </div>
  );
}
