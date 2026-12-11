// biome-ignore-all lint/a11y/useAriaPropsSupportedByRole: aria props are valid on the roles/landmarks used; Biome role inference is conservative
// biome-ignore-all lint/a11y/useSemanticElements: ARIA widget roles (radiogroup/tablist/dialog) are required by the design; native elements cannot express them
import type { CategorySlug } from "@ada/shared";
import { brand } from "@ada/shared";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { LogoLockup } from "@/components/brand";
import { IntentLink } from "@/components/ui/IntentLink";
import { localizedPath } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import type { ThemeMode } from "@/lib/theme";
import { CategoryNav, ExploreLinks } from "./CategoryNav";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { RegionSwitcher } from "./RegionSwitcher";
import { ThemeSwitcher } from "./ThemeSwitcher";

/** Brand lockup: inline SVG painted with theme tokens (no image request, follows light/dark automatically). */
export function Logo({ className = "h-9" }: { className?: string }) {
  const t = useTranslations("Shell");
  return (
    <Link
      href="/"
      aria-label={t("homeLink", { brand: brand.name })}
      className="inline-flex min-h-11 shrink-0 items-center rounded-sm"
    >
      <LogoLockup className={`w-auto ${className}`} />
    </Link>
  );
}

/** GET form to /ara: works without JS (and powers the WebSite SearchAction). */
function SearchEntry({ locale }: { locale: string }) {
  const t = useTranslations("Shell.search");
  return (
    <>
      <form
        role="search"
        action={localizedPath("/ara", locale)}
        method="get"
        className="relative hidden xl:block"
      >
        <label htmlFor="ada-header-search" className="sr-only">
          {t("label")}
        </label>
        <Search
          aria-hidden
          className="pointer-events-none absolute inset-y-0 start-3.5 z-[2] my-auto size-4 text-text-2"
        />
        <input
          id="ada-header-search"
          name="q"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t("placeholder")}
          className="ada-glass ada-glass-thin ada-glass-flat h-11 w-56 rounded-pill border-border-strong/60 ps-10 pe-4 text-sm text-text-1 transition-[width,border-color] duration-[var(--ada-dur-base)] placeholder:text-text-3 focus:w-72 focus:border-brand"
        />
      </form>
      <IntentLink
        href="/ara"
        aria-label={t("label")}
        className="ada-press inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-text-1 hover:bg-[color-mix(in_srgb,var(--ada-text-1)_7%,transparent)] xl:hidden"
      >
        <Search aria-hidden className="size-5" />
      </IntentLink>
    </>
  );
}

/**
 * Sticky app header. Row 1: logo, region, search, language, theme. Row 2: category tabs.
 * Heights: 56 (mobile) / 72 (desktop) for row 1 per DESIGN §5.
 */
export function SiteHeader({
  locale,
  theme,
  categories,
}: {
  locale: string;
  theme: ThemeMode;
  categories: CategorySlug[];
}) {
  const t = useTranslations("Shell");
  return (
    <header
      aria-label={t("header.label")}
      className="ada-header ada-glass ada-glass-bar sticky z-[var(--ada-z-header)]"
    >
      <span aria-hidden className="ada-header-shadow" />
      <div className="ada-container">
        <div className="flex h-[var(--ada-header-h)] items-center gap-2 md:gap-4">
          <Logo className="h-[32px] md:h-10" />
          <Suspense fallback={<div className="h-9 w-24" />}>
            <RegionSwitcher className="ms-1 ada-hide-easy" />
          </Suspense>
          <div className="flex-1" />
          <ExploreLinks />
          <SearchEntry locale={locale} />
          <LanguageSwitcher className="ada-hide-easy ada-hide-phone" />
          {/* phones: the footer carries the theme switch (the header row overflowed at 390 px) */}
          <div className="hidden md:block">
            <ThemeSwitcher initial={theme} />
          </div>
        </div>
        <div className="relative">
          <CategoryNav categories={categories} />
          {/* lg+: search returns at the bar's end once row 1 has scrolled away (scroll-driven, CSS only) */}
          <IntentLink
            href="/arama"
            aria-label={t("search.label")}
            className="ada-header-mark ada-press absolute inset-y-0 end-0 my-auto hidden size-10 items-center justify-center rounded-pill text-text-1 lg:inline-flex"
          >
            <Search aria-hidden className="size-[18px]" />
          </IntentLink>
        </div>
      </div>
    </header>
  );
}
