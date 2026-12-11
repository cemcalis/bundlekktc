// biome-ignore-all lint/security/noDangerouslySetInnerHtml: QR svg generated on the server from the configured store URL
"use client";

import { brand } from "@ada/shared";
import { Smartphone, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ExternalButtonLink } from "@/components/ui/Button";

/**
 * Install banner slot (DESIGN §1.7): one dismissible bar, only from the SECOND visit, never again
 * after dismissal. Renders nothing without a store URL (no fake links). Fixed + phone-only, so no CLS.
 */
export function AppDownloadBanner({ href, qrSvg }: { href?: string; qrSvg?: string }) {
  const t = useTranslations("Shell.appBanner");
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!href) return;
    try {
      if (localStorage.getItem("ada-app-banner") === "dismissed") return;
      const visits = Number(localStorage.getItem("ada-visits") ?? "0") + 1;
      localStorage.setItem("ada-visits", String(visits));
      setShow(visits >= 2);
    } catch {
      /* storage blocked: stay hidden */
    }
  }, [href]);
  if (!href || !show) return null;
  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem("ada-app-banner", "dismissed");
    } catch {
      /* ignore */
    }
  };
  return (
    <>
      {qrSvg ? (
        <aside
          aria-label={t("title", { brand: brand.name })}
          className="fixed bottom-4 end-4 z-[var(--ada-z-tab-bar)] hidden w-[300px] items-center gap-3 ada-glass-panel rounded-xl p-3 md:flex"
        >
          <a
            href={href}
            aria-label={t("cta")}
            className="block size-[92px] shrink-0 rounded-md bg-white p-1.5 text-black [&>svg]:size-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <div className="min-w-0 flex-1">
            <p className="ada-t-label">{t("title", { brand: brand.name })}</p>
            <p className="ada-t-caption text-text-2">{t("scan")}</p>
          </div>
          <button
            type="button"
            aria-label={t("dismiss")}
            onClick={dismiss}
            className="inline-flex size-9 shrink-0 items-center justify-center self-start rounded-pill text-text-2 hover:bg-bg-sunken"
          >
            <X aria-hidden className="size-4" />
          </button>
        </aside>
      ) : null}
      <aside
        aria-label={t("title", { brand: brand.name })}
        className="ada-above-tabbar fixed inset-x-3 bottom-3 z-[var(--ada-z-tab-bar)] flex items-center gap-3 ada-glass-panel rounded-xl p-3 md:hidden"
      >
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-soft-text">
          <Smartphone aria-hidden className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ada-t-label truncate">{t("title", { brand: brand.name })}</p>
          <p className="ada-t-caption truncate text-text-2">{t("text")}</p>
        </div>
        <ExternalButtonLink href={href} size="sm">
          {t("cta")}
        </ExternalButtonLink>
        <button
          type="button"
          aria-label={t("dismiss")}
          onClick={dismiss}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-pill text-text-2 hover:bg-bg-sunken"
        >
          <X aria-hidden className="size-4" />
        </button>
      </aside>
    </>
  );
}
