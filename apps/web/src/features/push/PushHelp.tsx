"use client";

import { Bell, Share, SquarePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useProfile } from "../profile/ProfileProvider";

/** G25: iPhone only delivers web notifications to a site added to the Home Screen. Three plain steps. */
export function IosInstallGuide() {
  const t = useTranslations("PushHelp.ios");
  const steps = [
    { icon: <Share aria-hidden />, title: t("s1"), hint: t("s1h") },
    { icon: <SquarePlus aria-hidden />, title: t("s2"), hint: t("s2h") },
    { icon: <Bell aria-hidden />, title: t("s3"), hint: t("s3h") },
  ];
  return (
    <div className="flex flex-col gap-3 rounded-md bg-bg-sunken p-4" data-testid="ios-install">
      <p className="ada-t-label">{t("title")}</p>
      <ol className="flex flex-col gap-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-start gap-3">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-soft-text [&_svg]:size-6">
              {s.icon}
            </span>
            <span className="flex flex-col">
              <span className="ada-t-body font-semibold">
                {i + 1}. {s.title}
              </span>
              <span className="ada-t-body-sm text-text-2">{s.hint}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** G49: what "izin ver" means, in words a first-time user knows. */
export function PermissionHelp() {
  const t = useTranslations("PushHelp.denied");
  const [ios, setIos] = useState(false);
  useEffect(() => setIos(/iphone|ipad|ipod/i.test(navigator.userAgent)), []);
  const steps = ios ? [t("i1"), t("i2"), t("i3")] : [t("a1"), t("a2"), t("a3")];
  return (
    <div className="flex flex-col gap-2 rounded-md bg-bg-sunken p-4" data-testid="permission-help">
      <p className="ada-t-label">{t("title")}</p>
      <ol className="ada-t-body-sm flex list-decimal flex-col gap-1 ps-5 text-text-2 marker:font-semibold">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="ada-t-caption text-text-3">{t("after")}</p>
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <span className="flex flex-col">
        <span className="ada-t-body font-semibold">{label}</span>
        {hint ? <span className="ada-t-body-sm text-text-2">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`ada-hit relative inline-flex h-8 w-14 shrink-0 items-center rounded-pill transition-colors ${checked ? "bg-brand" : "bg-border-strong"}`}
      >
        <span
          className={`absolute size-6 rounded-full bg-surface shadow-e1 transition-transform duration-[var(--ada-dur-fast)] start-1 ${checked ? "translate-x-6 rtl:-translate-x-6" : ""}`}
        />
      </button>
    </div>
  );
}

/** G24: the same controls the app has: which alerts, how many per day, quiet hours. Saved on the device profile. */
export function PushPrefs() {
  const t = useTranslations("PushHelp.prefs");
  const profile = useProfile();
  const p = profile.profile?.prefs.push;
  if (!p) return null;
  const set = (patch: Partial<typeof p>) => void profile.patchPrefs({ push: { ...p, ...patch } });
  const perDay = [1, 2, 3];
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3" data-testid="push-prefs">
      <Switch
        checked={p.breaking}
        onChange={(v) => set({ breaking: v })}
        label={t("breaking")}
        hint={t("breakingHint")}
      />
      <Switch
        checked={p.digest}
        onChange={(v) => set({ digest: v })}
        label={t("digest")}
        hint={t("digestHint")}
      />
      <Switch
        checked={p.districtAlerts}
        onChange={(v) => set({ districtAlerts: v })}
        label={t("district")}
        hint={t("districtHint")}
      />
      <div className="flex min-h-12 items-center justify-between gap-4">
        <span className="ada-t-body font-semibold" id="push-perday">
          {t("perDay")}
        </span>
        <div role="radiogroup" aria-labelledby="push-perday" className="flex gap-1">
          {perDay.map((n) => (
            // biome-ignore lint/a11y/useSemanticElements: radio-style pill group
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={p.maxPerDay === n}
              onClick={() => set({ maxPerDay: n })}
              className={`ada-press inline-flex size-11 items-center justify-center rounded-pill border font-bold tabular-nums ${
                p.maxPerDay === n
                  ? "border-brand bg-brand-soft text-brand-soft-text"
                  : "border-border-strong text-text-2"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <Switch
        checked={p.quietHours.enabled}
        onChange={(v) => set({ quietHours: { ...p.quietHours, enabled: v } })}
        label={t("quiet")}
        hint={t("quietHint", { from: p.quietHours.from, to: p.quietHours.to })}
      />
    </div>
  );
}
