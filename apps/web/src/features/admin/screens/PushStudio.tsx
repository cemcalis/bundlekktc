"use client";

import { OctagonX, Play } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { useL, useToasts } from "../runtime";
import { Async, Badge, Btn, ConfirmDialog, PageHeader, SegTabs } from "../ui";
import { PushComposer } from "./PushComposer";
import { PushDashboard } from "./PushDashboard";
import { CampaignDetail, PushHistory } from "./PushHistory";
import { PushRules } from "./PushRules";
import type { Campaign, Overview, Template } from "./PushShared";
import { PushTemplates } from "./PushTemplates";

type Tab = "panel" | "compose" | "rules" | "templates" | "history";
const TABS: Tab[] = ["panel", "compose", "rules", "templates", "history"];

/** Push Studio: the owner shapes instant notifications here (dashboard, composer, rules, templates, history). */
export function PushStudio() {
  const L = useL();
  const toast = useToasts();
  const router = useRouter();
  const sp = useSearchParams();
  const raw = sp.get("tab") as Tab | null;
  const tab: Tab = raw && TABS.includes(raw) ? raw : "panel";
  const setTab = (t: Tab) =>
    router.replace(t === "panel" ? "/admin/push" : `/admin/push?tab=${t}`, { scroll: false });
  const ov = useAdminQuery<Overview>(["push", "overview"], "push/overview", { refetchMs: 10_000 });
  const [open, setOpen] = useState<Campaign | null>(null);
  const [prefill, setPrefill] = useState<{ title: string; body: string; tier: Template["tier"] } | null>(
    null,
  );
  const [pauseAsk, setPauseAsk] = useState(false);
  const pause = useAdminMutation(
    (v: { paused: boolean; reason?: string }) => adminFetch("POST", "push/pause", v),
    {
      invalidate: [["push"]],
      onDone: (_r, v) => {
        setPauseAsk(false);
        toast.ok(
          v.paused
            ? L("Tüm bildirimler durduruldu", "All pushes paused")
            : L("Bildirimler devam ediyor", "Pushes resumed"),
        );
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  const paused = ov.data?.pause.paused ?? false;
  const pending = ov.data?.stats.pendingApproval ?? 0;

  return (
    <>
      <PageHeader
        title={L("Anlık bildirimler", "Push Studio")}
        subtitle={L(
          "Bildirimler ürünün kalbi: neyin, kime, ne zaman gideceğini buradan siz belirlersiniz.",
          "Notifications are the heart of the product: you decide what goes out, to whom and when.",
        )}
        actions={
          paused ? (
            <Btn
              variant="primary"
              icon={<Play className="size-4" aria-hidden />}
              loading={pause.isPending}
              onClick={() => pause.mutate({ paused: false })}
            >
              {L("Bildirimleri devam ettir", "Resume pushes")}
            </Btn>
          ) : (
            <Btn
              variant="secondary"
              className="border-breaking text-breaking hover:bg-breaking-soft"
              icon={<OctagonX className="size-4" aria-hidden />}
              onClick={() => setPauseAsk(true)}
            >
              {L("Tüm bildirimleri durdur", "Pause all pushes")}
            </Btn>
          )
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <SegTabs
          label={L("Bölüm", "Section")}
          value={tab}
          onChange={setTab}
          options={[
            {
              value: "panel",
              label: (
                <>
                  {L("Panel", "Dashboard")}
                  {pending > 0 ? (
                    <Badge tone="warn" className="ms-1.5">
                      {pending}
                    </Badge>
                  ) : null}
                </>
              ),
            },
            { value: "compose", label: L("Yeni bildirim", "Compose") },
            { value: "rules", label: L("Kurallar", "Rules") },
            { value: "templates", label: L("Şablonlar", "Templates") },
            { value: "history", label: L("Geçmiş", "History") },
          ]}
        />
      </div>

      {tab === "panel" ? (
        <Async q={ov} rows={6}>
          {(d) => <PushDashboard ov={d} onOpen={setOpen} />}
        </Async>
      ) : null}
      {tab === "compose" ? <PushComposer prefill={prefill} /> : null}
      {tab === "rules" ? <PushRules /> : null}
      {tab === "templates" ? (
        <PushTemplates
          onUse={(t) => {
            setPrefill({ title: t.title, body: t.body, tier: t.tier });
            setTab("compose");
          }}
        />
      ) : null}
      {tab === "history" ? <PushHistory onOpen={setOpen} /> : null}

      <CampaignDetail c={open} onClose={() => setOpen(null)} />
      <ConfirmDialog
        open={pauseAsk}
        onOpenChange={setPauseAsk}
        title={L("Tüm bildirimler durdurulsun mu?", "Pause every push?")}
        body={L(
          "Otomatik, planlı ve elle gönderim dahil hiçbir bildirim gitmez. Uygulama içi kutu dolmaya devam etmez. İstediğiniz an devam ettirebilirsiniz.",
          "Nothing goes out: automatic, scheduled and manual sends are all held. You can resume at any time.",
        )}
        confirmLabel={L("Durdur", "Pause")}
        busy={pause.isPending}
        reason={{ required: true }}
        onConfirm={(reason) => pause.mutate({ paused: true, reason })}
      />
    </>
  );
}
