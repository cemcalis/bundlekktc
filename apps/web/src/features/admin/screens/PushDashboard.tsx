"use client";

import { Check, CircleAlert, Radio, X } from "lucide-react";
import { useState } from "react";
import { adminFetch, useAdminMutation } from "../client";
import { fmtDateTime, fmtNum, fmtRel } from "../format";
import { useL, useLang, useNow, useToasts } from "../runtime";
import { Badge, Btn, Card, ConfirmDialog, EmptyBox, Table, Td, Th, Tr, Warn } from "../ui";
import {
  type Campaign,
  fmtLag,
  type Overview,
  pct,
  StateBadge,
  useKindLabel,
  useTierLabel,
} from "./PushShared";

const secs = (iso: string | null, now: number) =>
  iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function QueueCard({ items }: { items: Campaign[] }) {
  const L = useL();
  const toast = useToasts();
  const now = useNow(1000);
  const [rejecting, setRejecting] = useState<Campaign | null>(null);
  const decide = useAdminMutation(
    (v: { id: string; kind: "approve" | "reject"; reason?: string }) =>
      adminFetch("POST", `push/campaigns/${v.id}/${v.kind}`, v.reason ? { reason: v.reason } : {}),
    {
      invalidate: [["push"]],
      onDone: (_r, v) =>
        toast.ok(
          v.kind === "approve"
            ? L("Gönderildi", "Sent")
            : L("Reddedildi, gönderilmeyecek", "Rejected, will not be sent"),
        ),
      onFail: (e) => toast.fail(e.message),
    },
  );
  return (
    <Card
      title={L("Onay bekleyen son dakika bildirimleri", "Breaking pushes awaiting approval")}
      bodyClassName="flex flex-col gap-3"
    >
      {items.length === 0 ? (
        <p className="text-[0.875rem] text-text-2">
          {L(
            "Onay bekleyen bildirim yok. Kurallar sekmesinden onay adımını açabilirsiniz: süre dolunca bildirim kendiliğinden gider, siz reddederseniz gitmez.",
            "Nothing waiting. Turn on the approval step in Rules: the push goes out by itself when the countdown ends unless you reject it.",
          )}
        </p>
      ) : (
        items.map((c) => {
          const left = secs(c.autoSendAt, now);
          return (
            <div
              key={c.id}
              className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-bg-sunken p-3"
            >
              <div className="min-w-0 flex-1 basis-60">
                <div className="text-[0.9375rem] font-semibold text-text-1">{c.body}</div>
                <div className="mt-0.5 text-[12.5px] text-text-2">
                  {L("Tetikleyici", "Trigger")}: {c.reason ?? "-"}
                </div>
              </div>
              <Badge tone="warn">
                {left > 0
                  ? L(`${mmss(left)} sonra otomatik gider`, `auto-sends in ${mmss(left)}`)
                  : L("Gönderiliyor…", "Sending…")}
              </Badge>
              <div className="flex gap-2">
                <Btn
                  variant="primary"
                  icon={<Check className="size-4" aria-hidden />}
                  loading={decide.isPending}
                  onClick={() => decide.mutate({ id: c.id, kind: "approve" })}
                >
                  {L("Şimdi gönder", "Send now")}
                </Btn>
                <Btn
                  variant="secondary"
                  icon={<X className="size-4" aria-hidden />}
                  onClick={() => setRejecting(c)}
                >
                  {L("Reddet", "Reject")}
                </Btn>
              </div>
            </div>
          );
        })
      )}
      <ConfirmDialog
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        title={L("Bu bildirim gönderilmesin mi?", "Reject this push?")}
        body={rejecting?.body}
        confirmLabel={L("Reddet", "Reject")}
        busy={decide.isPending}
        reason={{ required: false }}
        onConfirm={(reason) => {
          if (rejecting) decide.mutate({ id: rejecting.id, kind: "reject", reason });
          setRejecting(null);
        }}
      />
    </Card>
  );
}

export function CampaignTable({
  items,
  onOpen,
  empty,
}: {
  items: Campaign[];
  onOpen?: (c: Campaign) => void;
  empty?: string;
}) {
  const L = useL();
  const { lang } = useLang();
  const now = useNow(30_000);
  const tier = useTierLabel();
  const kind = useKindLabel();
  if (items.length === 0) return <EmptyBox title={empty ?? L("Henüz bildirim yok", "No pushes yet")} />;
  return (
    <Table className="rounded-none border-0">
      <thead>
        <tr>
          <Th>{L("Zaman", "When")}</Th>
          <Th>{L("Tür", "Kind")}</Th>
          <Th>{L("Bildirim", "Push")}</Th>
          <Th>{L("Durum", "Status")}</Th>
          <Th className="text-end">{L("Hedef", "Audience")}</Th>
          <Th className="text-end">{L("Gönderilen", "Sent")}</Th>
          <Th className="text-end">{L("Açılma", "Opened")}</Th>
          <Th className="text-end">{L("Gecikme", "Latency")}</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((c) => (
          <Tr key={c.id} {...(onOpen ? { onClick: () => onOpen(c) } : {})}>
            <Td className="whitespace-nowrap text-text-2">{fmtRel(c.sentAt ?? c.createdAt, now, lang)}</Td>
            <Td className="whitespace-nowrap">
              <span className="text-text-2">{kind(c.kind)}</span> · {tier(c.tier)}
            </Td>
            <Td className="max-w-[28ch]">
              <div className="truncate font-medium">{c.title}</div>
              <div className="truncate text-[0.8125rem] text-text-3">{c.body}</div>
            </Td>
            <Td>
              <StateBadge state={c.state} />
            </Td>
            <Td className="text-end tabular-nums">{fmtNum(c.stats?.eligible ?? null, lang)}</Td>
            <Td className="text-end tabular-nums">{fmtNum(c.stats?.sent ?? null, lang)}</Td>
            <Td className="text-end tabular-nums">
              {c.delivery.pushed > 0
                ? `${fmtNum(c.delivery.opened, lang)} · ${pct(c.delivery.opened, c.delivery.pushed)}`
                : "-"}
            </Td>
            <Td className="text-end tabular-nums text-text-2">{fmtLag(c.stats?.publisherLagMs, lang)}</Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

export function PushDashboard({ ov, onOpen }: { ov: Overview; onOpen: (c: Campaign) => void }) {
  const L = useL();
  const { lang } = useLang();
  const s = ov.stats;
  const mode = ov.senders.dryRun;
  return (
    <div className="flex flex-col gap-5">
      {mode ? (
        <Warn tone="info">
          {L(
            "Deneme modundasınız: bildirimler telefonlara gitmiyor, yalnızca uygulamadaki Bildirimler kutusuna düşüyor. Canlıya geçmek için aşağıdaki “Canlıya geçiş” maddelerini tamamlayın.",
            "Dry-run: pushes do not reach phones, they only land in the in-app inbox. To go live, finish the “Go live” checklist below.",
          )}
        </Warn>
      ) : null}
      {ov.pause.paused ? (
        <Warn tone="bad">
          {L("Tüm bildirimler durduruldu", "All pushes are paused")}
          {ov.pause.reason ? `: ${ov.pause.reason}` : ""}
        </Warn>
      ) : null}
      {ov.election ? (
        <Warn>
          {L(
            "Seçim modu açık: hukuki kapılar ve Kurallar sekmesindeki seçim davranışı uygulanıyor.",
            "Election mode is on: legal gates and the election behaviour from Rules apply.",
          )}
        </Warn>
      ) : null}

      <section className="rounded-xl border border-border bg-surface shadow-[var(--ada-shadow-e1)]">
        <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0 rtl:md:divide-x-reverse">
          <Hero
            label={mode ? L("Uygulama kutusuna düşen", "Landed in the app inbox") : L("Gönderilen", "Sent")}
            value={fmtNum(mode ? s.inboxOnly + s.sent : s.sent, lang)}
            sub={
              mode
                ? L(`son ${s.windowHours} saat, telefona gitmedi`, `last ${s.windowHours} h, not pushed`)
                : L(
                    `son ${s.windowHours} saat · ${s.devices.total} cihaz`,
                    `last ${s.windowHours} h · ${s.devices.total} devices`,
                  )
            }
          />
          <Hero
            label={L("Açılma oranı", "Open rate")}
            value={s.openRate === null ? "-" : `%${s.openRate}`}
            sub={
              s.openRate === null
                ? L("Henüz açılan bildirim yok", "No opens yet")
                : L(`${s.opened} / ${s.delivered} bildirim açıldı`, `${s.opened} of ${s.delivered} opened`)
            }
          />
          <Hero
            label={L("Yayından telefona", "Publish to phone")}
            value={fmtLag(s.latency.publisherMedianMs, lang)}
            sub={L(
              `ortanca süre · haberi fark etme ${fmtLag(s.latency.detectMedianMs, lang)}`,
              `median · detection ${fmtLag(s.latency.detectMedianMs, lang)}`,
            )}
          />
        </div>
        <dl className="flex flex-wrap gap-x-7 gap-y-2 border-t border-border px-5 py-3 text-[0.875rem]">
          <Health
            label={L("Onay bekleyen", "Awaiting approval")}
            value={fmtNum(s.pendingApproval, lang)}
            tone={s.pendingApproval > 0 ? "warn" : undefined}
          />
          <Health label={L("Planlı", "Scheduled")} value={fmtNum(s.scheduled, lang)} />
          <Health label={L("Teslim edilen", "Delivered")} value={fmtNum(s.delivered, lang)} />
          <Health
            label={L("Hata", "Failures")}
            value={fmtNum(s.failed, lang)}
            tone={s.failed > 0 ? "bad" : undefined}
          />
          <Health
            label={L("Cihaz", "Devices")}
            value={`${fmtNum(s.devices.total, lang)} (Expo ${s.devices.expo}, Web ${s.devices.webpush})`}
          />
        </dl>
      </section>

      <QueueCard items={ov.queue} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={L("Canlıya geçiş", "Go live")} bodyClassName="flex flex-col gap-3">
          <Ready
            ok={ov.senders.expoToken}
            label="Expo (iOS + Android)"
            hint={L("EXPO_ACCESS_TOKEN", "EXPO_ACCESS_TOKEN")}
          />
          <Ready
            ok={ov.senders.vapid}
            label="Web Push (VAPID)"
            hint="ADA_VAPID_PUBLIC_KEY / ADA_VAPID_PRIVATE_KEY"
          />
          <Ready
            ok={ov.senders.pushFlag}
            label={L("Canlı gönderim anahtarı", "Live switch")}
            hint="ADA_PUSH_ENABLED=true"
          />
          <Ready
            ok={ov.testDevices > 0}
            label={L("Test cihazı", "Test device")}
            hint={L(`${ov.testDevices} kayıtlı`, `${ov.testDevices} registered`)}
          />
          <div className="flex items-center gap-2 text-[12.5px] text-text-2">
            <Radio className="size-4" aria-hidden />
            {L(
              "Hızlı tarama: yeni haber geldikten ~2 sn sonra, ayrıca her 20 sn.",
              "Fast scan: ~2 s after new articles land, plus every 20 s.",
            )}
          </div>
        </Card>
        <Card title={L("Planlı bildirimler", "Scheduled pushes")} bodyClassName="p-0">
          {ov.scheduled.length === 0 ? (
            <p className="p-4 text-[0.875rem] text-text-2">
              {L("Planlı bildirim yok.", "No scheduled pushes.")}
            </p>
          ) : (
            <ul>
              {ov.scheduled.map((c) => (
                <li key={c.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => onOpen(c)}
                    className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-start hover:bg-bg-sunken"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[0.9375rem] font-medium text-text-1">
                        {c.title}
                      </span>
                      <span className="block truncate text-[12.5px] text-text-3">{c.body}</span>
                    </span>
                    <Badge tone="info">{fmtDateTime(c.scheduledAt, lang)}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={L("Son gönderimler", "Recent pushes")} bodyClassName="p-0">
        <CampaignTable items={ov.recent} onOpen={onOpen} />
      </Card>
    </div>
  );
}

function Ready({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  const L = useL();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[0.9375rem] font-medium text-text-1">{label}</div>
        <div className="truncate font-mono text-[0.8125rem] text-text-3">{hint}</div>
      </div>
      <Badge tone={ok ? "ok" : "mute"}>
        {ok ? <Check className="size-3.5" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
        {ok ? L("Hazır", "Ready") : L("Kurulu değil", "Not set")}
      </Badge>
    </div>
  );
}

function Hero({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 px-5 py-5">
      <div className="text-[0.875rem] font-medium text-text-2">{label}</div>
      <div
        style={{ fontFamily: "var(--ada-font-display)" }}
        className="mt-1.5 text-[44px] font-semibold leading-none tracking-tight tabular-nums text-text-1"
      >
        {value}
      </div>
      <div className="mt-2 text-[12.5px] text-text-3">{sub}</div>
    </div>
  );
}

function Health({ label, value, tone }: { label: string; value: string; tone?: "warn" | "bad" }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-text-2">{label}</dt>
      <dd
        className={`font-semibold tabular-nums ${tone === "bad" ? "text-breaking" : tone === "warn" ? "text-warning" : "text-text-1"}`}
      >
        {value}
      </dd>
    </div>
  );
}
