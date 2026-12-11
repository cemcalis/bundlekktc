"use client";

import type { CategorySlug } from "@ada/shared";
import { useLocale, useTranslations } from "next-intl";
import { IntentLink } from "@/components/ui/IntentLink";
import { LinkTabs } from "@/components/ui/Tabs";
import { usePathname } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/categories";
import { isTabActive } from "@/lib/nav";

/** Category tabs (+ Rehber) for the header's second row. */
export function CategoryNav({ categories }: { categories: CategorySlug[] }) {
  const locale = useLocale();
  const t = useTranslations("Shell.nav");
  const base = [
    { href: "/", label: t("home"), exact: true },
    ...categories.map((c) => ({ href: `/${c}`, label: categoryLabel(c, locale) })),
    { href: "/rehber", label: t("guide") },
  ];
  // phones scroll one long row; from lg up the feature links live in the header's first row (ExploreLinks)
  const more = [
    { href: "/kisa", label: t("kisa") },
    { href: "/ozet", label: t("digest") },
    { href: "/icerik-magazasi", label: t("store"), match: ["/benim-adam"] },
    { href: "/oyunlar", label: t("games") },
  ];
  return (
    <>
      <div className="lg:hidden">
        <LinkTabs label={t("label")} tabs={[...base, ...more]} />
      </div>
      <div className="hidden lg:block">
        <LinkTabs label={t("label")} tabs={base} />
      </div>
    </>
  );
}

/** Feature shortcuts (Kısa, Özet, Mağaza, Oyunlar) for the desktop header row; hidden on phones. */
export function ExploreLinks() {
  const t = useTranslations("Shell.nav");
  const pathname = usePathname();
  const items = [
    { href: "/kisa", label: t("kisa") },
    { href: "/ozet", label: t("digest") },
    { href: "/icerik-magazasi", label: t("store"), match: ["/benim-adam"] },
    { href: "/oyunlar", label: t("games") },
  ];
  return (
    <nav aria-label={t("more")} className="hidden items-center gap-1 lg:flex">
      {items.map((i) => {
        const active = isTabActive(pathname, i);
        return (
          <IntentLink
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={`ada-press ada-t-label inline-flex min-h-11 items-center whitespace-nowrap rounded-pill px-3 transition-colors duration-[var(--ada-dur-fast)] ${
              active
                ? "bg-brand-soft text-brand-soft-text"
                : "text-text-2 hover:bg-[color-mix(in_srgb,var(--ada-text-1)_7%,transparent)] hover:text-text-1"
            }`}
          >
            {i.label}
          </IntentLink>
        );
      })}
    </nav>
  );
}
