"use client";

import { Ban } from "lucide-react";
import { useState } from "react";
import { adminFetch, qs, useAdminMutation, useAdminQuery } from "../client";
import { fmtDateTime, fmtNum } from "../format";
import { useL, useLang, useToasts } from "../runtime";
import { Async, Btn, Card, Modal, Mono, SegTabs, Select, Table, Td, Th, Tr } from "./../ui";
import { CampaignTable } from "./PushDashboard";
import { type Campaign, fmtLag, pct, StateBadge, useKindLabel, useTierLabel } from "./PushShared";

interface AuditRow {
  id: string;
  at: string;
  actor: string;
  action: string;
  subjectId: string | null;
  reason: string | null;
  detail: Record<string, unknown> | null;
}

export function CampaignDetail({ c, onClose }: { c: Campaign | null; onClose: () => void }) {
  const L = useL();
  const { lang } = useLang();
  const toast = useToasts();
  const tier = useTierLabel();
  const kind = useKindLabel();
  const cancel = useAdminMutation((id: string) => adminFetch("POST", `push/campaigns/${id}/cancel`), {
    invalidate: [["push"]],
    onDone: () => {
      toast.ok(L("İptal edildi", "Cancelled"));
      onClose();
    },
    onFail: (e) => toast.fail(e.message),
  });
  if (!c) return null;
  const s = c.stats;
  const d = c.delivery;
  const row = (k: string, v: React.ReactNode) => (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-1.5 text-[0.875rem] last:border-b-0">
      <span className="text-text-2">{k}</span>
      <span className="text-end font-medium tabular-nums text-text-1">{v}</span>
    </div>
  );
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      wide
      title={c.title}
      description={c.body}
      footer={
        c.state === "scheduled" || c.state === "pending_approval" ? (
          <Btn
            variant="danger"
            icon={<Ban className="size-4" aria-hidden />}
            loading={cancel.isPending}
            onClick={() => cancel.mutate(c.id)}
          >
            {L("İptal et", "Cancel")}
          </Btn>
        ) : undefined
      }
    >
      <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
        <div>
          {row(L("Durum", "Status"), <StateBadge state={c.state} />)}
          {row(L("Tür", "Kind"), `${kind(c.kind)} · ${tier(c.tier)}`)}
          {row(L("Oluşturan", "Created by"), c.createdBy)}
          {row(L("Karar veren", "Decided by"), c.decidedBy ?? "-")}
          {row(L("Oluşturuldu", "Created"), fmtDateTime(c.createdAt, lang))}
          {row(L("Gönderildi", "Sent"), fmtDateTime(c.sentAt, lang))}
          {c.reason ? row(L("Tetikleyici / not", "Trigger / note"), <Mono>{c.reason}</Mono>) : null}
          {c.path || c.url ? row(L("Açılış", "Opens"), <Mono>{c.url ?? c.path}</Mono>) : null}
        </div>
        <div>
          {row(L("Hedef cihaz", "Eligible devices"), fmtNum(s?.eligible ?? null, lang))}
          {row(L("Gönderilen", "Sent"), fmtNum(s?.sent ?? null, lang))}
          {row(L("Teslim onaylı", "Delivered"), fmtNum(d.sent, lang))}
          {row(L("Açılan", "Opened"), `${fmtNum(d.opened, lang)} (${pct(d.opened, d.pushed)})`)}
          {row(L("Yalnız kutuya", "Inbox only"), fmtNum(s?.inboxOnly ?? d.inboxOnly, lang))}
          {row(
            L("Sessiz saat / limit / ara", "Quiet / cap / gap"),
            `${s?.skipped.quiet ?? 0} / ${s?.skipped.cap ?? 0} / ${s?.skipped.gap ?? 0}`,
          )}
          {row(L("Hata", "Failed"), fmtNum(s?.failed ?? d.failed, lang))}
          {row(L("Geçersiz anahtar silindi", "Dead tokens pruned"), fmtNum(s?.invalidTokens ?? 0, lang))}
          {row(L("Yayın → push", "Publish → push"), fmtLag(s?.publisherLagMs, lang))}
          {row(L("Tespit → push", "Detect → push"), fmtLag(s?.detectLagMs, lang))}
        </div>
      </div>
      {c.signals ? (
        <pre
          className="mt-4 max-h-40 overflow-auto rounded-md bg-bg-sunken p-3 text-[0.8125rem] text-text-2"
          dir="ltr"
        >
          {JSON.stringify(c.signals, null, 1)}
        </pre>
      ) : null}
    </Modal>
  );
}

export function PushHistory({ onOpen }: { onOpen: (c: Campaign) => void }) {
  const L = useL();
  const { lang } = useLang();
  const [view, setView] = useState<"history" | "audit">("history");
  const [state, setState] = useState("");
  const [kind, setKind] = useState("");
  const hist = useAdminQuery<{ items: Campaign[] }>(
    ["push", "history", state, kind],
    `push/campaigns${qs({ state, kind, limit: 100 })}`,
  );
  const audit = useAdminQuery<{ items: AuditRow[] }>(["push", "audit"], "push/audit?limit=100", {
    enabled: view === "audit",
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SegTabs
          label={L("Görünüm", "View")}
          value={view}
          onChange={setView}
          options={[
            { value: "history", label: L("Geçmiş", "History") },
            { value: "audit", label: L("Denetim kaydı", "Audit log") },
          ]}
        />
        {view === "history" ? (
          <>
            <Select
              aria-label={L("Durum", "Status")}
              className="w-auto"
              value={state}
              onChange={(e) => setState(e.target.value)}
            >
              <option value="">{L("Tüm durumlar", "All statuses")}</option>
              {["sent", "pending_approval", "scheduled", "rejected", "cancelled", "failed"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Select
              aria-label={L("Tür", "Kind")}
              className="w-auto"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="">{L("Tüm türler", "All kinds")}</option>
              <option value="auto">{L("Otomatik", "Auto")}</option>
              <option value="manual">{L("Elle", "Manual")}</option>
              <option value="digest">{L("Özet", "Digest")}</option>
            </Select>
          </>
        ) : null}
      </div>
      {view === "history" ? (
        <Async q={hist} rows={6}>
          {(d) => <CampaignTable items={d.items} onOpen={onOpen} />}
        </Async>
      ) : (
        <Card title={L("Kim ne gönderdi, ne değiştirdi", "Who sent or changed what")} bodyClassName="p-0">
          <Async q={audit} rows={6}>
            {(d) => (
              <Table>
                <thead>
                  <tr>
                    <Th>{L("Zaman", "When")}</Th>
                    <Th>{L("Kim", "Who")}</Th>
                    <Th>{L("İşlem", "Action")}</Th>
                    <Th>{L("Ayrıntı", "Detail")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((a) => (
                    <Tr key={a.id}>
                      <Td className="whitespace-nowrap text-text-2">{fmtDateTime(a.at, lang)}</Td>
                      <Td>{a.actor}</Td>
                      <Td className="whitespace-nowrap font-medium">{a.action.replace(/^push\./, "")}</Td>
                      <Td className="max-w-[48ch] truncate text-text-2">
                        {a.reason ? `${a.reason} · ` : ""}
                        {a.detail ? summarize(a.detail) : ""}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Async>
        </Card>
      )}
    </div>
  );
}

function summarize(d: Record<string, unknown>): string {
  const { ip: _ip, before: _b, after: _a, ...rest } = d;
  const s = JSON.stringify(rest);
  return s === "{}" ? "" : s.slice(0, 160);
}
