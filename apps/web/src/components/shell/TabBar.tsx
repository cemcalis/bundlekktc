"use client";

import { Compass, Headphones, Newspaper, Search, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { IntentLink } from "@/components/ui/IntentLink";
import { usePathname } from "@/i18n/navigation";
import { isTabActive } from "@/lib/nav";

/** Pages that own the bottom edge (story action bar, full-screen decks): the tab bar steps aside. */
const HIDDEN_ON = ["/haber", "/okuyucu", "/kisa"];

/**
 * Phone navigation (G11): five labelled tabs fixed to the thumb zone, so Rehber and the digest are one tap
 * away instead of hiding at the end of a scrolling chip row. Phones only; Kolay mod ships its own bar.
 * `html:has(.ada-tabbar)` raises --ada-tabbar-h so fixed banners and the page end clear the bar (readable.css).
 */
export function TabBar() {
  const t = useTranslations("Shell.tabbar");
  const path = usePathname();
  if (HIDDEN_ON.some((r) => path === r || path.startsWith(`${r}/`))) return null;
  const tabs: { href: string; label: string; icon: ReactNode; exact?: boolean; match?: string[] }[] = [
    { href: "/", label: t("news"), icon: <Newspaper aria-hidden />, exact: true },
    { href: "/rehber", label: t("guide"), icon: <Compass aria-hidden /> },
    { href: "/ozet", label: t("listen"), icon: <Headphones aria-hidden /> },
    { href: "/arama", label: t("search"), icon: <Search aria-hidden />, match: ["/ara"] },
    {
      href: "/ayarlar",
      label: t("me"),
      icon: <UserRound aria-hidden />,
      match: ["/kaydedilenler", "/takip", "/benim-adam"],
    },
  ];
  return (
    <nav aria-label={t("label")} className="ada-tabbar ada-hide-easy ada-glass ada-glass-bar md:hidden">
      <ul>
        {tabs.map((tb) => {
          const active = isTabActive(path, tb);
          return (
            <li key={tb.href}>
              <IntentLink
                href={tb.href}
                aria-current={active ? "page" : undefined}
                className="ada-tabbar-link ada-press"
              >
                <span className="ada-tabbar-icon">{tb.icon}</span>
                <span className="ada-tabbar-label">{tb.label}</span>
              </IntentLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
