"use client";
import { placeName } from "@ada/shared";

import { MAIN_DISTRICTS, type Prefs } from "@ada/shared";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/shell/ThemeSwitcher";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Overlay";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/Toast";
import { Link } from "@/i18n/navigation";
import { analyticsEnabledByBuild, isOptedOut, rotateAnalyticsId, setOptOut } from "@/lib/analytics";
import { deviceApi } from "@/lib/device";
import type { ThemeMode } from "@/lib/theme";
import { GrowthSettingsLinks } from "../growth/GrowthSettingsLinks";
import { PushOptIn } from "../push/PushOptIn";
import { InstallCard } from "../pwa/InstallCard";
import { EasyModeSettings } from "../settings/EasyModeSettings";
import { useProfile } from "./ProfileProvider";

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border py-5 last:border-b-0">
      <div>
        <h2 className="ada-t-h3">{title}</h2>
        {hint ? <p className="ada-t-body-sm mt-1 text-text-2">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function SettingsPanel({ theme }: { theme: ThemeMode }) {
  const t = useTranslations("Rest.me");
  const ta = useTranslations("action");
  const locale = useLocale();
  const p = useProfile();
  const toast = useToast();
  const [optOut, setOpt] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setOpt(isOptedOut()), []);
  const prefs = p.profile?.prefs;

  const toggleAnalytics = (off: boolean) => {
    setOptOut(off);
    setOpt(off);
    if (p.hasDevice) void p.patchPrefs({ analyticsOptOut: off } as Partial<Prefs>);
  };
  const download = async () => {
    if (!p.hasDevice) return toast.show(t("exportNone"));
    try {
      const data = await deviceApi().devices.export();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "ada-export.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      /* surfaced by absence of download; a toast would claim success */
    }
  };
  const remove = async () => {
    setConfirm(false);
    const had = p.hasDevice;
    await p.removeAll();
    rotateAnalyticsId();
    toast.show(had ? t("deleteDone") : t("deleteNone"));
  };

  return (
    <div className="flex max-w-2xl flex-col">
      <EasyModeSettings />
      <GrowthSettingsLinks />
      <Row title={t("appearance")}>
        <ThemeSwitcher initial={theme} variant="labels" />
      </Row>
      <Row title={t("language")} hint={t("languageHint")}>
        <div>
          <LanguageSwitcher className="border border-border-strong" />
        </div>
      </Row>
      <Row title={t("district")} hint={t("districtHint")}>
        <select
          aria-label={t("district")}
          value={prefs?.district ?? ""}
          onChange={(e) => void p.patchPrefs({ district: (e.target.value || null) as Prefs["district"] })}
          className="h-11 w-full max-w-xs rounded-md border border-border-strong bg-surface px-3 text-text-1"
        >
          <option value="">{t("districtNone")}</option>
          {MAIN_DISTRICTS.map((d) => (
            <option key={d.id} value={d.id}>
              {placeName(locale, d)}
            </option>
          ))}
        </select>
      </Row>
      <Row title={t("headline")}>
        <Segmented<"neutral" | "original">
          label={t("headline")}
          value={prefs?.headlineMode ?? "neutral"}
          onChange={(v) => void p.patchPrefs({ headlineMode: v })}
          options={[
            { value: "neutral", label: t("headlineNeutral") },
            { value: "original", label: t("headlineOriginal") },
          ]}
        />
      </Row>
      <Row title={t("notifications")} hint={t("notificationsText")}>
        <InstallCard />
        <PushOptIn variant="settings" />
      </Row>
      <Row title={t("privacy")} hint={t("privacyText")}>
        <p className="ada-t-caption w-fit rounded-pill bg-bg-sunken px-3 py-1 text-text-2">
          {p.hasDevice ? t("hasProfile") : t("noProfile")}
        </p>
        {analyticsEnabledByBuild ? (
          <div className="flex flex-col gap-2 rounded-lg ada-card p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="ada-t-label">{t("analytics")}</p>
                <p className="ada-t-body-sm text-text-2">{t("analyticsText")}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!optOut}
                aria-label={t("analytics")}
                onClick={() => toggleAnalytics(!optOut)}
                className={`ada-hit relative inline-flex h-7 w-12 shrink-0 items-center rounded-pill transition-colors ${optOut ? "bg-border-strong" : "bg-brand"}`}
              >
                <span
                  className={`absolute size-5 rounded-full bg-surface shadow-e1 transition-[inset-inline-start] ${optOut ? "start-1" : "start-6"}`}
                />
              </button>
            </div>
            <div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  rotateAnalyticsId();
                  toast.show(t("rotated"));
                }}
              >
                {t("rotateId")}
              </Button>
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-3 rounded-lg ada-card p-4">
          <p className="ada-t-body-sm text-text-2">{t("exportText")}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={download}>
              {t("export")}
            </Button>
            <Button variant="breaking" onClick={() => setConfirm(true)}>
              {t("delete")}
            </Button>
          </div>
        </div>
        <Link
          href="/gizlilik"
          className="ada-t-label inline-flex min-h-11 w-fit items-center underline underline-offset-4"
        >
          {t("legalLinks")}
        </Link>
      </Row>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent title={t("deleteConfirmTitle")} description={t("deleteConfirmText")} modal>
          <div className="flex flex-col gap-3 pt-3">
            <p className="ada-t-body text-text-2">{t("deleteConfirmText")}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <DialogClose asChild>
                <Button variant="secondary">{ta("cancel")}</Button>
              </DialogClose>
              <Button variant="danger" onClick={remove}>
                {t("delete")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
