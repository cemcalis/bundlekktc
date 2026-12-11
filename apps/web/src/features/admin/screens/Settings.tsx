"use client";

import { brand } from "@ada/shared";
import { Vote } from "lucide-react";
import { useEffect, useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { fmtDateTime } from "../format";
import { useL, useLang, useToasts } from "../runtime";
import {
  Async,
  Badge,
  Btn,
  Card,
  ConfirmDialog,
  Field,
  PageHeader,
  Table,
  Td,
  Textarea,
  Th,
  Toggle,
  Tr,
  Warn,
} from "../ui";
import { AiStatusCard } from "./AiStatusCard";

interface Election {
  enabled: boolean;
  env: boolean;
  setting: boolean;
  banner: string | null;
}

export function SettingsScreen() {
  const L = useL();
  const { lang } = useLang();
  const toast = useToasts();
  const q = useAdminQuery<Election>(["election"], "election");
  const kv = useAdminQuery<{ items: { key: string; value: unknown; updatedAt: string }[] }>(
    ["settings"],
    "settings",
  );
  const [banner, setBanner] = useState("");
  const [confirm, setConfirm] = useState<boolean | null>(null);
  useEffect(() => {
    if (q.data) setBanner(q.data.banner ?? "");
  }, [q.data]);
  const save = useAdminMutation(
    (v: { enabled: boolean; banner: string | null; reason: string }) =>
      adminFetch<Election>("PUT", "election", {
        enabled: v.enabled,
        banner: v.banner,
        ...(v.reason ? { reason: v.reason } : {}),
      }),
    {
      invalidate: [["election"], ["health"]],
      onDone: () => {
        toast.ok(L("Seçim modu güncellendi", "Election mode updated"));
        setConfirm(null);
      },
      onFail: (e) => toast.fail(e.message),
    },
  );

  return (
    <>
      <PageHeader
        title={L("Ayarlar", "Settings")}
        subtitle={L(
          "Seçim modu, yapay zekâ durumu ve marka bilgileri.",
          "Election mode, AI status and brand info.",
        )}
      />
      <div className="flex flex-col gap-5">
        <Card
          title={
            <span className="inline-flex items-center gap-2">
              <Vote className="size-4" aria-hidden />
              {L("Seçim modu", "Election mode")}
            </span>
          }
        >
          <Async q={q} rows={3}>
            {(e) => (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[0.9375rem] font-medium">
                      {L("Seçim modu açık", "Election mode on")}
                    </div>
                    <div className="text-[0.8125rem] text-text-2">
                      {L(
                        "Açıkken siyasi içerikte yapay zekâ metni, anketler ve sponsorluk kısıtlanır; sitede banner gösterilir.",
                        "While on, AI text, polls and sponsorship on political content are restricted and a banner is shown.",
                      )}
                    </div>
                  </div>
                  <Toggle
                    checked={e.setting}
                    onChange={(v) => setConfirm(v)}
                    label={L("Seçim modu", "Election mode")}
                    busy={save.isPending}
                  />
                </div>
                <div className="flex flex-wrap gap-2 text-[0.8125rem]">
                  <Badge tone={e.enabled ? "bad" : "mute"}>
                    {L("etkin", "effective")}: {String(e.enabled)}
                  </Badge>
                  <Badge>env ADA_ELECTION_MODE: {String(e.env)}</Badge>
                  <Badge>
                    {L("ayar", "setting")}: {String(e.setting)}
                  </Badge>
                </div>
                {e.env && !e.setting ? (
                  <Warn tone="warn">
                    {L(
                      "Ortam değişkeni (ADA_ELECTION_MODE) mod açık tutuyor; buradan kapatılamaz.",
                      "The ADA_ELECTION_MODE env var keeps the mode on; it cannot be turned off here.",
                    )}
                  </Warn>
                ) : null}
                <Field
                  label={L("Banner metni", "Banner text")}
                  hint={L(
                    "Sitede ve uygulamada seçim modu bannerı olarak görünür. Boş bırakılırsa varsayılan metin kullanılır.",
                    "Shown as the election banner on site and app. Empty uses the default text.",
                  )}
                >
                  {(id) => (
                    <Textarea
                      id={id}
                      rows={2}
                      maxLength={300}
                      value={banner}
                      onChange={(ev) => setBanner(ev.target.value)}
                    />
                  )}
                </Field>
                <div>
                  <Btn
                    variant="primary"
                    loading={save.isPending}
                    disabled={banner.trim() === (e.banner ?? "")}
                    onClick={() =>
                      save.mutate({ enabled: e.setting, banner: banner.trim() || null, reason: "banner" })
                    }
                  >
                    {L("Banner'ı kaydet", "Save banner")}
                  </Btn>
                </div>
              </div>
            )}
          </Async>
        </Card>

        <AiStatusCard />

        <Card title={L("Marka bilgisi", "Brand info")}>
          <dl className="grid gap-x-6 gap-y-2 text-[0.875rem] sm:grid-cols-[160px_minmax(0,1fr)]">
            <dt className="text-text-3">{L("Ad", "Name")}</dt>
            <dd className="font-semibold">{brand.name}</dd>
            <dt className="text-text-3">{L("Alan adı", "Domain")}</dt>
            <dd>{brand.domain}</dd>
            <dt className="text-text-3">Slug / bundle</dt>
            <dd>
              {brand.slug} · {brand.bundleId}
            </dd>
            <dt className="text-text-3">{L("Slogan", "Tagline")}</dt>
            <dd>
              {brand.tagline_tr} / {brand.tagline_en}
            </dd>
            {Object.entries(brand.socials).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-text-3 capitalize">{k}</dt>
                <dd className="break-all">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[0.8125rem] text-text-3">
            {L(
              "Marka adı @ada/shared içinden gelir; adı değiştirmek için `pnpm rename-brand` kullanın.",
              "The brand comes from @ada/shared; use `pnpm rename-brand` to change it.",
            )}
          </p>
        </Card>

        <Card title={L("Sistem ayarları (salt okunur)", "System settings (read-only)")} bodyClassName="p-0">
          <Async
            q={kv}
            rows={2}
            isEmpty={(d) => d.items.length === 0}
            empty={
              <p className="p-4 text-[0.875rem] text-text-2">
                {L("Kayıtlı ayar yok.", "No stored settings.")}
              </p>
            }
          >
            {(d) => (
              <Table className="rounded-none border-0">
                <thead>
                  <tr>
                    <Th>{L("Anahtar", "Key")}</Th>
                    <Th>{L("Değer", "Value")}</Th>
                    <Th>{L("Güncellendi", "Updated")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((r) => (
                    <Tr key={r.key}>
                      <Td className="font-mono text-[0.8125rem]">{r.key}</Td>
                      <Td className="max-w-[40ch] truncate font-mono text-[0.8125rem] text-text-2">
                        {JSON.stringify(r.value)}
                      </Td>
                      <Td className="whitespace-nowrap text-text-2">{fmtDateTime(r.updatedAt, lang)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Async>
        </Card>
      </div>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm
            ? L("Seçim modunu aç", "Turn election mode on")
            : L("Seçim modunu kapat", "Turn election mode off")
        }
        body={
          confirm
            ? L(
                "Siyasi içerikte yapay zekâ metni gizlenir ve site genelinde banner gösterilir.",
                "AI text on political content is hidden and a banner is shown site-wide.",
              )
            : L(
                "Kısıtlamalar kalkar. Seçim dönemindeyseniz kapatmayın.",
                "Restrictions are lifted. Do not turn it off during an election period.",
              )
        }
        confirmLabel={confirm ? L("Aç", "Turn on") : L("Kapat", "Turn off")}
        tone={confirm ? "danger" : "primary"}
        reason={{}}
        busy={save.isPending}
        onConfirm={(reason) =>
          confirm !== null && save.mutate({ enabled: confirm, banner: banner.trim() || null, reason })
        }
      />
    </>
  );
}
