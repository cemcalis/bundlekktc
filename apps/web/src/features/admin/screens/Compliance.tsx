"use client";

import { Check, Clock, Gavel, Plus, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { adminFetch, qs, useAdminMutation, useAdminQuery } from "../client";
import { fmtCountdown, fmtDateTime, fmtRel } from "../format";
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
  Textarea,
  Th,
  Tr,
  Warn,
} from "../ui";

/* ------------------------------------------------------------------ takedowns */

interface Takedown {
  id: string;
  receivedAt: string;
  channel: string;
  requesterName: string;
  requesterEmail: string;
  organization: string | null;
  sourceId: string | null;
  url: string | null;
  scope: string[];
  message: string;
  acknowledgeBy: string;
  interimDueAt: string;
  status: "received" | "acknowledged" | "interim_applied" | "decided" | "rejected";
  acknowledgedAt: string | null;
  interimAppliedAt: string | null;
  decidedAt: string | null;
  decision: string | null;
  overdue: boolean;
  hoursLeft: number;
}

interface ReportRow {
  id: string;
  target_kind: string;
  target_id: string;
  ai_kind: string | null;
  reason: string;
  note: string | null;
  handled: number;
  created_at: string;
}

const tdTone = (s: string) =>
  s === "received"
    ? "warn"
    : s === "acknowledged" || s === "interim_applied"
      ? "info"
      : s === "decided"
        ? "ok"
        : "mute";

/** SLA chip: 24 h interim-measure countdown, red when overdue, amber under 6 h. */
function Sla({ t, now }: { t: Takedown; now: number }) {
  const L = useL();
  if (t.status === "decided" || t.status === "rejected" || t.interimAppliedAt) {
    return <Badge tone="ok">{L("süre tamam", "SLA met")}</Badge>;
  }
  const c = fmtCountdown(t.interimDueAt, now);
  const tone = c.ms < 0 ? "bad" : c.ms < 6 * 3_600_000 ? "warn" : "info";
  return (
    <Badge tone={tone} className="tabular-nums">
      <Clock className="size-3" aria-hidden />
      {c.ms < 0 ? L(`${c.text} gecikti`, `${c.text} overdue`) : L(`${c.text} kaldı`, `${c.text} left`)}
    </Badge>
  );
}

export function Takedowns() {
  const L = useL();
  const [tab, setTab] = useState<"takedowns" | "reports">("takedowns");
  const [open, setOpen] = useState(true);
  const [sel, setSel] = useState<string | null>(null);
  const now = useNow(15_000);
  const { lang } = useLang();
  const list = useAdminQuery<{ items: Takedown[] }>(
    ["takedowns", open],
    `takedowns${qs({ open: open ? "true" : undefined, limit: 100 })}`,
    { refetchMs: 60_000 },
  );

  return (
    <>
      <PageHeader
        title={L("Başvurular", "Takedowns")}
        subtitle={L(
          "Yayıncı başvuruları 24 saat içinde ara önlemle karşılanır. Sayaçlar başvurunun alındığı andan işler.",
          "Publisher requests get an interim measure within 24 h. Timers run from the moment of receipt.",
        )}
        actions={
          <SegTabs
            label={L("Bölüm", "Section")}
            value={tab}
            onChange={setTab}
            options={[
              { value: "takedowns", label: L("Başvurular", "Requests") },
              { value: "reports", label: L("Bildirimler", "Reports") },
            ]}
          />
        }
      />
      {tab === "takedowns" ? (
        <>
          <div className="mb-4">
            <SegTabs
              label={L("Filtre", "Filter")}
              value={open ? "open" : "all"}
              onChange={(v) => setOpen(v === "open")}
              options={[
                { value: "open", label: L("Açık", "Open") },
                { value: "all", label: L("Tümü", "All") },
              ]}
            />
          </div>
          <Async
            q={list}
            isEmpty={(d) => d.items.length === 0}
            empty={
              <EmptyBox
                title={L("Açık başvuru yok", "No open requests")}
                hint={L(
                  "Yeni başvurular burada 24 saatlik sayaçla görünür.",
                  "New requests appear here with a 24 h timer.",
                )}
              />
            }
          >
            {(d) => (
              <Table>
                <thead>
                  <tr>
                    <Th>{L("Başvuran", "Requester")}</Th>
                    <Th>{L("Kapsam", "Scope")}</Th>
                    <Th>{L("Durum", "Status")}</Th>
                    <Th>{L("24 sa süre", "24 h SLA")}</Th>
                    <Th>{L("Alındı", "Received")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((t) => (
                    <Tr key={t.id} onClick={() => setSel(t.id)}>
                      <Td>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSel(t.id);
                          }}
                          className="font-semibold hover:underline"
                        >
                          {t.requesterName}
                        </button>
                        <div className="text-[0.8125rem] text-text-3">
                          {t.organization ?? t.sourceId ?? t.requesterEmail}
                        </div>
                      </Td>
                      <Td>
                        <span className="flex flex-wrap gap-1">
                          {t.scope.map((s) => (
                            <Badge key={s}>{s}</Badge>
                          ))}
                        </span>
                      </Td>
                      <Td>
                        <Badge tone={tdTone(t.status)}>{t.status}</Badge>
                      </Td>
                      <Td>
                        <Sla t={t} now={now} />
                      </Td>
                      <Td className="whitespace-nowrap text-text-2">{fmtRel(t.receivedAt, now, lang)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Async>
          {sel ? <TakedownDrawer id={sel} onClose={() => setSel(null)} /> : null}
        </>
      ) : (
        <Reports />
      )}
    </>
  );
}

interface ApplyReport {
  articlesTakenDown: number;
  storiesAffected: number;
  imagesPurged: number;
  aiReverted: number;
  sourceStatus: string | null;
}

function TakedownDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const L = useL();
  const toast = useToasts();
  const { lang } = useLang();
  const now = useNow(15_000);
  const d = useAdminQuery<Takedown>(["takedowns", "detail", id], `takedowns/${id}`);
  const [apply, setApply] = useState(false);
  const [resolve, setResolve] = useState<"decided" | "rejected" | null>(null);
  const [decision, setDecision] = useState("");
  const [report, setReport] = useState<ApplyReport | null>(null);
  const inv = [["takedowns"], ["health"], ["sources"], ["stories"]];

  const ack = useAdminMutation(() => adminFetch("POST", `takedowns/${id}/acknowledge`), {
    invalidate: inv,
    onDone: () => toast.ok(L("Alındı olarak işaretlendi", "Acknowledged")),
    onFail: (e) => toast.fail(e.message),
  });
  const doApply = useAdminMutation(() => adminFetch<ApplyReport>("POST", `takedowns/${id}/apply`), {
    invalidate: inv,
    onDone: (r) => {
      setReport(r);
      setApply(false);
      toast.ok(L("Ara önlem uygulandı", "Interim measure applied"));
    },
    onFail: (e) => toast.fail(e.message),
  });
  const doResolve = useAdminMutation(
    (v: { outcome: "decided" | "rejected"; decision: string }) =>
      adminFetch("POST", `takedowns/${id}/resolve`, v),
    {
      invalidate: inv,
      onDone: () => {
        toast.ok(L("Karar kaydedildi", "Decision recorded"));
        setResolve(null);
        onClose();
      },
      onFail: (e) => toast.fail(e.message),
    },
  );

  return (
    <Modal
      wide
      open
      onOpenChange={(o) => !o && onClose()}
      title={d.data ? `${d.data.requesterName}` : id}
      description={
        d.data
          ? `${d.data.requesterEmail}${d.data.organization ? ` · ${d.data.organization}` : ""}`
          : undefined
      }
      footer={<Btn onClick={onClose}>{L("Kapat", "Close")}</Btn>}
    >
      <Async q={d} rows={5}>
        {(t) => {
          const closed = t.status === "decided" || t.status === "rejected";
          return (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={tdTone(t.status)}>{t.status}</Badge>
                <Sla t={t} now={now} />
                <span className="text-[0.8125rem] text-text-3">
                  {L("Alındı", "Received")}: {fmtDateTime(t.receivedAt, lang)} ·{" "}
                  {L("Ara önlem son", "Interim by")}: {fmtDateTime(t.interimDueAt, lang)}
                </span>
              </div>
              <Card title={L("Başvuru", "Request")} bodyClassName="flex flex-col gap-2 text-[0.875rem]">
                <div className="flex flex-wrap gap-1">
                  {t.scope.map((s) => (
                    <Badge key={s}>{s}</Badge>
                  ))}
                </div>
                {t.sourceId ? (
                  <div>
                    {L("Kaynak", "Source")}: <strong>{t.sourceId}</strong>
                  </div>
                ) : null}
                {t.url ? <div className="break-all">URL: {t.url}</div> : null}
                <p className="whitespace-pre-wrap rounded-md bg-bg-sunken p-3">{t.message}</p>
                {t.decision ? (
                  <p className="rounded-md border border-border p-3">
                    <strong>{L("Karar", "Decision")}:</strong> {t.decision}
                  </p>
                ) : null}
              </Card>
              {report ? (
                <Warn tone="info">
                  {L("Ara önlem sonucu", "Interim result")}: {report.articlesTakenDown}{" "}
                  {L("makale kaldırıldı", "articles taken down")}, {report.storiesAffected}{" "}
                  {L("haber etkilendi", "stories affected")}, {report.imagesPurged}{" "}
                  {L("görsel temizlendi", "images purged")}, {report.aiReverted}{" "}
                  {L("yapay zekâ metni geri alındı", "AI texts reverted")}
                  {report.sourceStatus ? `, ${L("kaynak", "source")}: ${report.sourceStatus}` : ""}
                </Warn>
              ) : null}
              {!closed ? (
                <div className="flex flex-wrap gap-2">
                  {t.status === "received" ? (
                    <Btn
                      icon={<Check className="size-4" />}
                      loading={ack.isPending}
                      onClick={() => ack.mutate(undefined)}
                    >
                      {L("Alındı bildir", "Acknowledge")}
                    </Btn>
                  ) : null}
                  {!t.interimAppliedAt ? (
                    <Btn
                      variant="danger"
                      icon={<ShieldAlert className="size-4" />}
                      onClick={() => setApply(true)}
                    >
                      {L("Ara önlemi uygula", "Apply interim measure")}
                    </Btn>
                  ) : null}
                  <Btn
                    variant="primary"
                    icon={<Gavel className="size-4" />}
                    onClick={() => setResolve("decided")}
                  >
                    {L("Karara bağla", "Resolve")}
                  </Btn>
                  <Btn onClick={() => setResolve("rejected")}>{L("Reddet", "Reject")}</Btn>
                </div>
              ) : null}
            </div>
          );
        }}
      </Async>
      <ConfirmDialog
        open={apply}
        onOpenChange={setApply}
        title={L("Ara önlemi uygula", "Apply interim measure")}
        body={L(
          "Kapsama göre kaynak durdurulur, içerik 410 yapılır, görseller temizlenir ve yapay zekâ metni geri alınır. İşlem tek adımda yapılır ve günlüğe yazılır.",
          "Depending on scope the source is paused, items answer 410, images are purged and AI text is reverted. One transaction, logged.",
        )}
        confirmLabel={L("Uygula", "Apply")}
        busy={doApply.isPending}
        onConfirm={() => doApply.mutate(undefined)}
      />
      <Modal
        open={resolve !== null}
        onOpenChange={(o) => !o && setResolve(null)}
        title={
          resolve === "rejected"
            ? L("Başvuruyu reddet", "Reject request")
            : L("Başvuruyu karara bağla", "Resolve request")
        }
        description={L(
          "Karar gerekçesi kayda geçer ve başvurana iletilebilir.",
          "The reasoning is recorded and can be sent to the requester.",
        )}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setResolve(null)}>
              {L("Vazgeç", "Cancel")}
            </Btn>
            <Btn
              variant="primary"
              loading={doResolve.isPending}
              disabled={decision.trim().length < 5}
              onClick={() => resolve && doResolve.mutate({ outcome: resolve, decision: decision.trim() })}
            >
              {L("Kaydet", "Save")}
            </Btn>
          </>
        }
      >
        <Field label={L("Karar", "Decision")}>
          {(fid) => (
            <Textarea
              id={fid}
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              rows={4}
              maxLength={2000}
            />
          )}
        </Field>
      </Modal>
    </Modal>
  );
}

function Reports() {
  const L = useL();
  const toast = useToasts();
  const { lang } = useLang();
  const now = useNow();
  const q = useAdminQuery<{ items: ReportRow[] }>(["reports"], "reports?handled=false&limit=100");
  const handle = useAdminMutation((id: string) => adminFetch("POST", `reports/${id}/handle`), {
    invalidate: [["reports"], ["health"]],
    onDone: () => toast.ok(L("İşlendi", "Handled")),
    onFail: (e) => toast.fail(e.message),
  });
  return (
    <Async
      q={q}
      isEmpty={(d) => d.items.length === 0}
      empty={
        <EmptyBox
          title={L("İncelenecek bildirim yok", "No pending reports")}
          hint={L(
            "Okurların bildirdiği yapay zekâ metni ve haber sorunları burada toplanır.",
            "Reader reports on AI text and stories collect here.",
          )}
        />
      }
    >
      {(d) => (
        <Table>
          <thead>
            <tr>
              <Th>{L("Hedef", "Target")}</Th>
              <Th>{L("Neden", "Reason")}</Th>
              <Th>{L("Not", "Note")}</Th>
              <Th>{L("Zaman", "When")}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {d.items.map((r) => (
              <Tr key={r.id}>
                <Td>
                  {r.target_kind} <span className="text-text-3">{r.target_id}</span>
                  {r.ai_kind ? <Badge className="ms-1">{r.ai_kind}</Badge> : null}
                </Td>
                <Td>{r.reason}</Td>
                <Td className="max-w-[28ch] truncate text-text-2">{r.note ?? "-"}</Td>
                <Td className="whitespace-nowrap text-text-2">{fmtRel(r.created_at, now, lang)}</Td>
                <Td className="text-end">
                  <Btn
                    size="sm"
                    loading={handle.isPending && handle.variables === r.id}
                    onClick={() => handle.mutate(r.id)}
                  >
                    {L("İşlendi", "Mark handled")}
                  </Btn>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Async>
  );
}

/* ------------------------------------------------------------------ corrections + audit log */

interface Correction {
  id: string;
  subjectKind: string;
  subjectId: string | null;
  subjectPath: string | null;
  whatChanged: string;
  reason: string;
  actor: string;
  isPublic: boolean;
  createdAt: string;
}
interface LogRow {
  id?: string;
  at?: string;
  createdAt?: string;
  actor: string;
  action: string;
  subjectKind: string | null;
  subjectId: string | null;
  reason: string | null;
}

export function Corrections() {
  const L = useL();
  const [tab, setTab] = useState<"corrections" | "log">("corrections");
  return (
    <>
      <PageHeader
        title={L("Düzeltmeler", "Corrections")}
        subtitle={L(
          "Yayınlanan düzeltmeler herkese açık düzeltme sayfasında görünür. Her yönetici işlemi denetim günlüğüne yazılır.",
          "Published corrections appear on the public corrections page. Every admin action is written to the audit log.",
        )}
        actions={
          <SegTabs
            label={L("Bölüm", "Section")}
            value={tab}
            onChange={setTab}
            options={[
              { value: "corrections", label: L("Düzeltmeler", "Corrections") },
              { value: "log", label: L("Denetim günlüğü", "Audit log") },
            ]}
          />
        }
      />
      {tab === "corrections" ? <CorrectionList /> : <AuditLog />}
    </>
  );
}

function CorrectionList() {
  const L = useL();
  const toast = useToasts();
  const { lang } = useLang();
  const q = useAdminQuery<{ items: Correction[] }>(["corrections"], "corrections?limit=100");
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("story");
  const [subjectId, setSubjectId] = useState("");
  const [what, setWhat] = useState("");
  const [reason, setReason] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const create = useAdminMutation(
    () =>
      adminFetch("POST", "corrections", {
        subjectKind: kind,
        ...(subjectId.trim() ? { subjectId: subjectId.trim() } : {}),
        whatChanged: what.trim(),
        reason: reason.trim(),
        isPublic,
      }),
    {
      invalidate: [["corrections"]],
      onDone: () => {
        toast.ok(L("Düzeltme kaydedildi", "Correction logged"));
        setOpen(false);
        setWhat("");
        setReason("");
        setSubjectId("");
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>
          {L("Düzeltme ekle", "Log correction")}
        </Btn>
      </div>
      <Async
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyBox title={L("Henüz düzeltme yok", "No corrections yet")} />}
      >
        {(d) => (
          <Table>
            <thead>
              <tr>
                <Th>{L("Konu", "Subject")}</Th>
                <Th>{L("Ne değişti", "What changed")}</Th>
                <Th>{L("Neden", "Reason")}</Th>
                <Th>{L("Görünürlük", "Visibility")}</Th>
                <Th>{L("Tarih", "Date")}</Th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((c) => (
                <Tr key={c.id}>
                  <Td>
                    <Badge>{c.subjectKind}</Badge>{" "}
                    <span className="text-[0.8125rem] text-text-3">{c.subjectId ?? c.subjectPath}</span>
                  </Td>
                  <Td className="max-w-[36ch]">{c.whatChanged}</Td>
                  <Td className="max-w-[28ch] text-text-2">{c.reason}</Td>
                  <Td>
                    <Badge tone={c.isPublic ? "ok" : "mute"}>
                      {c.isPublic ? L("herkese açık", "public") : L("iç", "internal")}
                    </Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-text-2">{fmtDateTime(c.createdAt, lang)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Async>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={L("Düzeltme ekle", "Log correction")}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setOpen(false)}>
              {L("Vazgeç", "Cancel")}
            </Btn>
            <Btn
              variant="primary"
              loading={create.isPending}
              disabled={what.trim().length < 5 || reason.trim().length < 3}
              onClick={() => create.mutate(undefined)}
            >
              {L("Kaydet", "Save")}
            </Btn>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label={L("Konu türü", "Subject kind")}>
            {(id) => (
              <Select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
                {["story", "article", "ai_text", "digest", "ask"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={L("Konu kimliği / kısa kod", "Subject id / short id")}>
            {(id) => <Input id={id} value={subjectId} onChange={(e) => setSubjectId(e.target.value)} />}
          </Field>
          <Field label={L("Ne değişti", "What changed")}>
            {(id) => (
              <Textarea
                id={id}
                rows={3}
                value={what}
                onChange={(e) => setWhat(e.target.value)}
                maxLength={1000}
              />
            )}
          </Field>
          <Field label={L("Neden", "Reason")}>
            {(id) => (
              <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            )}
          </Field>
          <label className="flex items-center gap-2 text-[0.875rem]">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="size-4 accent-brand"
            />
            {L("Herkese açık düzeltme sayfasında göster", "Show on the public corrections page")}
          </label>
        </div>
      </Modal>
    </>
  );
}

function AuditLog() {
  const L = useL();
  const { lang } = useLang();
  const [action, setAction] = useState("");
  const q = useAdminQuery<{ items: LogRow[] }>(
    ["log", action],
    `moderation-log${qs({ limit: 100, action })}`,
  );
  return (
    <>
      <div className="mb-4 max-w-xs">
        <Input
          aria-label={L("Eylem filtresi", "Action filter")}
          placeholder={L("Eylem (örn. source.patch)", "Action (e.g. source.patch)")}
          value={action}
          onChange={(e) => setAction(e.target.value.trim())}
        />
      </div>
      <Async
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyBox title={L("Kayıt yok", "No entries")} />}
      >
        {(d) => (
          <Table>
            <thead>
              <tr>
                <Th>{L("Zaman", "Time")}</Th>
                <Th>{L("Eylem", "Action")}</Th>
                <Th>{L("Konu", "Subject")}</Th>
                <Th>{L("Gerekçe", "Reason")}</Th>
                <Th>{L("Yapan", "Actor")}</Th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((r, i) => (
                <Tr key={r.id ?? i}>
                  <Td className="whitespace-nowrap text-text-2">{fmtDateTime(r.at ?? r.createdAt, lang)}</Td>
                  <Td>
                    <Badge>{r.action}</Badge>
                  </Td>
                  <Td className="text-[0.8125rem] text-text-2">
                    {r.subjectKind} {r.subjectId}
                  </Td>
                  <Td className="max-w-[32ch] truncate text-text-2">{r.reason ?? "-"}</Td>
                  <Td>{r.actor}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Async>
    </>
  );
}
