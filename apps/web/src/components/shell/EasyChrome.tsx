"use client";

import { ArrowLeft, Compass, House, Search, Settings } from "lucide-react";
import { useLocale } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { getEasyCopy } from "@/features/settings/easy-copy";
import { Link, usePathname, useRouter } from "@/i18n/navigation";

/**
 * Kolay mod navigation: four big labelled tabs (icon + words, no gestures) and an always-visible
 * "Geri" button on every page except the home page. Loaded only when the mode is on (see EasyMount).
 */
export default function EasyChrome() {
  const locale = useLocale();
  const c = getEasyCopy(locale);
  const path = usePathname();
  const router = useRouter();
  const [canGoBack, setCanGoBack] = useState(false);
  useEffect(() => setCanGoBack(window.history.length > 1), []);
  const tabs: { href: string; label: string; icon: ReactNode; match: (p: string) => boolean }[] = [
    { href: "/", label: c.tabHome, icon: <House aria-hidden className="size-7" />, match: (p) => p === "/" },
    {
      href: "/rehber",
      label: c.tabGuide,
      icon: <Compass aria-hidden className="size-7" />,
      match: (p) => p.startsWith("/rehber"),
    },
    {
      href: "/arama",
      label: c.tabSearch,
      icon: <Search aria-hidden className="size-7" />,
      match: (p) => p.startsWith("/arama") || p.startsWith("/ara"),
    },
    {
      href: "/ayarlar",
      label: c.tabSettings,
      icon: <Settings aria-hidden className="size-7" />,
      match: (p) => p.startsWith("/ayarlar"),
    },
  ];
  return (
    <div className="ada-easy-chrome">
      {path !== "/" ? (
        <div className="ada-easy-back">
          <button
            type="button"
            onClick={() => (canGoBack ? router.back() : router.push("/"))}
            className="ada-easy-keep"
          >
            <ArrowLeft aria-hidden className="size-6 rtl:-scale-x-100" />
            {c.back}
          </button>
        </div>
      ) : null}
      <nav aria-label={c.navLabel} className="ada-easy-tabs">
        {tabs.map((tb) => (
          <Link
            key={tb.href}
            href={tb.href}
            className="ada-easy-tab"
            aria-current={tb.match(path) ? "page" : undefined}
          >
            {tb.icon}
            {tb.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
