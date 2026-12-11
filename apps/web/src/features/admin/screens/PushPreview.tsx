"use client";

import { brand } from "@ada/shared";
import { Bell, Camera, Flashlight, Signal, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { useL } from "../runtime";
import { SegTabs } from "../ui";

export interface PreviewContent {
  title: string;
  body: string;
  image?: string | null;
}

type Os = "ios" | "android";
type Theme = "system" | "dark" | "light";

/** App icon stand-in: brand initial on the brand colour (the real icon ships with the app binary). */
function AppIcon({ rounded }: { rounded: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center bg-brand text-[1rem] font-bold text-brand-contrast",
        rounded,
      )}
    >
      {brand.name.slice(0, 1)}
    </span>
  );
}

/* The wallpaper is derived from the brand token and darkened, so white lock-screen text keeps AA contrast in both console themes. */
const WALLPAPER =
  "linear-gradient(168deg, color-mix(in srgb, var(--ada-brand) 52%, black) 0%, color-mix(in srgb, var(--ada-brand) 82%, black) 58%, color-mix(in srgb, var(--ada-accent) 62%, black) 135%)";
/* Notification surface: 88 % opaque so text stays AA on any wallpaper; real devices blur behind it. */
const GLASS = "color-mix(in srgb, var(--ada-surface-raised) 88%, transparent)";

function IosCard({ c, now }: { c: PreviewContent; now: string }) {
  return (
    <div
      style={{ background: GLASS }}
      className="flex gap-2.5 rounded-[20px] p-3 shadow-[var(--ada-shadow-e3)] backdrop-blur-xl"
    >
      <AppIcon rounded="rounded-[9px]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[13.5px] font-semibold text-text-1">{c.title || "…"}</span>
          <span className="shrink-0 text-[11.5px] text-text-3">{now}</span>
        </div>
        <p className="mt-0.5 line-clamp-3 text-[0.875rem] leading-snug text-text-1">{c.body || "…"}</p>
      </div>
      {c.image ? (
        // biome-ignore lint/performance/noImgElement: admin preview of an arbitrary remote notification image
        <img src={c.image} alt="" className="size-11 shrink-0 rounded-md object-cover" />
      ) : null}
    </div>
  );
}

function AndroidCard({ c, now }: { c: PreviewContent; now: string }) {
  return (
    <div style={{ background: GLASS }} className="rounded-[24px] p-3.5 shadow-[var(--ada-shadow-e3)]">
      <div className="flex items-center gap-1.5 text-[11.5px] text-text-2">
        <span
          aria-hidden
          className="grid size-4 place-items-center rounded-full bg-brand text-brand-contrast"
        >
          <Bell className="size-2.5" />
        </span>
        <span className="font-medium">{brand.name}</span>
        <span aria-hidden>•</span>
        <span>{now}</span>
      </div>
      <div className="mt-2 flex gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[0.9375rem] font-semibold text-text-1">{c.title || "…"}</div>
          <p className="mt-0.5 line-clamp-3 text-[0.875rem] leading-snug text-text-2">{c.body || "…"}</p>
        </div>
        {c.image ? (
          // biome-ignore lint/performance/noImgElement: admin preview of an arbitrary remote notification image
          <img src={c.image} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Phone-style preview of the push on a lock screen, as iOS and Android show it. "Koyu" re-skins the notification
 * with the dark tokens (data-theme subtree); the wallpaper and the bezel stay fixed like a real device.
 */
export function PushPreview({ variants }: { variants: { tr: PreviewContent; en?: PreviewContent } }) {
  const L = useL();
  const [os, setOs] = useState<Os>("ios");
  const [theme, setTheme] = useState<Theme>("system");
  const [lang, setLang] = useState<"tr" | "en">("tr");
  const c = lang === "en" && variants.en?.title ? variants.en : variants.tr;
  const now = lang === "en" ? "now" : "şimdi";
  const [clock, setClock] = useState({ time: "", day: "" });
  useEffect(() => {
    const d = new Date();
    const loc = lang === "en" ? "en-GB" : "tr-TR";
    setClock({
      time: new Intl.DateTimeFormat(loc, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Nicosia",
      }).format(d),
      day: new Intl.DateTimeFormat(loc, {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Nicosia",
      }).format(d),
    });
  }, [lang]);
  const ios = os === "ios";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SegTabs
          label={L("Cihaz", "Device")}
          value={os}
          onChange={setOs}
          options={[
            { value: "ios", label: "iPhone" },
            { value: "android", label: "Android" },
          ]}
        />
        <SegTabs
          label={L("Önizleme teması", "Preview theme")}
          value={theme}
          onChange={setTheme}
          options={[
            { value: "system", label: L("Açık", "Light") },
            { value: "dark", label: L("Koyu", "Dark") },
          ]}
        />
        <SegTabs
          label={L("Önizleme dili", "Preview language")}
          value={lang}
          onChange={setLang}
          options={[
            { value: "tr", label: "TR" },
            { value: "en", label: "EN" },
          ]}
        />
      </div>
      <div
        className="relative mx-auto w-full max-w-[272px] rounded-[44px] bg-black p-[7px] shadow-[var(--ada-shadow-e3)]"
        role="img"
        aria-label={L("Bildirim önizlemesi", "Notification preview")}
      >
        <div
          style={{ background: WALLPAPER }}
          className="relative flex h-[520px] flex-col overflow-hidden rounded-[37px] px-3.5 pb-4 pt-3 text-white"
        >
          <div className="flex items-center justify-between px-2 text-[0.8125rem] font-semibold" aria-hidden>
            <span className="tabular-nums">{clock.time}</span>
            {ios ? (
              <span className="h-[22px] w-20 rounded-pill bg-black" />
            ) : (
              <span className="size-2.5 rounded-full bg-black" />
            )}
            <span className="flex items-center gap-1">
              <Signal className="size-3" />
              <Wifi className="size-3" />
            </span>
          </div>
          <div className={ios ? "mb-7 mt-6 text-center" : "mb-7 mt-8 ps-2"}>
            <div className="min-h-4 text-[0.875rem] font-medium text-white/90">{clock.day}</div>
            <div
              style={{ fontFamily: "var(--ada-font-display)" }}
              className={`font-semibold leading-none tabular-nums ${ios ? "mt-1 text-[68px]" : "mt-2 text-[60px]"}`}
            >
              {clock.time}
            </div>
          </div>
          <div data-theme={theme === "dark" ? "dark" : undefined} className="text-text-1">
            {ios ? <IosCard c={c} now={now} /> : <AndroidCard c={c} now={now} />}
          </div>
          <div className="mt-auto flex items-end justify-between px-3" aria-hidden>
            <span className="grid size-10 place-items-center rounded-full bg-white/20">
              <Flashlight className="size-[18px]" />
            </span>
            <span className="grid size-10 place-items-center rounded-full bg-white/20">
              <Camera className="size-[18px]" />
            </span>
          </div>
          <div className="mx-auto mt-4 h-1 w-24 rounded-pill bg-white/80" aria-hidden />
        </div>
      </div>
    </div>
  );
}
