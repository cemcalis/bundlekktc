// biome-ignore-all lint/a11y/useAriaPropsSupportedByRole: aria props are valid on the roles/landmarks used; Biome role inference is conservative
// biome-ignore-all lint/a11y/useSemanticElements: ARIA widget roles (radiogroup/tablist/dialog) are required by the design; native elements cannot express them
import { brand } from "@ada/shared";
import { Camera, MessageCircle, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/categories";
import { LEGAL_LINKS, ME_LINKS, type ShellConfig } from "@/lib/shell-config";
import type { ThemeMode } from "@/lib/theme";
import { Logo } from "./SiteHeader";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeSwitcher } from "./ThemeSwitcher";

const SOCIALS = [
  { key: "instagram", Icon: Camera, label: "Instagram" },
  { key: "facebook", Icon: Users, label: "Facebook" },
  { key: "whatsapp", Icon: MessageCircle, label: "WhatsApp" },
] as const;

export function SiteFooter({
  locale,
  config,
  theme,
  year,
}: {
  locale: string;
  config: ShellConfig;
  theme: ThemeMode;
  year: number;
}) {
  const t = useTranslations("Shell.footer");
  const tagline = useTranslations("brand")("tagline");
  const col = "grid grid-cols-2 gap-x-4 md:flex md:flex-col md:gap-0";
  const heading = "ada-t-label col-span-2 mb-1 text-text-1 md:mb-2";
  const link =
    "ada-t-body-sm inline-flex min-h-11 items-center text-text-2 md:min-h-9 hover:text-text-1 hover:underline underline-offset-4";
  return (
    <footer aria-label={t("label")} className="ada-card mt-16 rounded-t-[28px] border-b-0">
      <div className="ada-container grid gap-10 py-10 md:grid-cols-[1.5fr_1fr_1fr_1fr] md:gap-8 md:py-12">
        <div className="flex flex-col gap-4">
          <Logo className="h-10" />
          <p className="font-display text-lg font-semibold text-text-1">{tagline}</p>
          <p className="ada-t-body-sm max-w-[44ch] text-text-2">{t("aiNote")}</p>
          <div className="flex items-center gap-1" aria-label={t("follow")} role="group">
            {SOCIALS.map(({ key, Icon, label }) => {
              const href = config.socials[key] ?? brand.socials[key as keyof typeof brand.socials];
              return href ? (
                <a
                  key={key}
                  href={href}
                  target="_blank"
                  rel="noopener"
                  aria-label={label}
                  className="ada-press inline-flex size-11 items-center justify-center rounded-pill text-text-2 hover:bg-surface hover:text-text-1"
                >
                  <Icon aria-hidden className="size-5" />
                </a>
              ) : null;
            })}
          </div>
        </div>
        <nav aria-label={t("categories")} className={col}>
          <h2 className={heading}>{t("categories")}</h2>
          {config.categories.map((c) => (
            <Link key={c} href={`/${c}`} className={link}>
              {categoryLabel(c, locale)}
            </Link>
          ))}
        </nav>
        <nav aria-label={t("me")} className={col}>
          <h2 className={heading}>{t("me")}</h2>
          {ME_LINKS.map((l) => (
            <Link key={l.key} href={l.href} className={link}>
              {t(`meLinks.${l.key}`)}
            </Link>
          ))}
        </nav>
        <nav aria-label={t("legal")} className={col}>
          <h2 className={heading}>{t("legal")}</h2>
          {LEGAL_LINKS.map((l) => (
            <Link key={l.key} href={l.href} className={link}>
              {t(`links.${l.key}`)}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t border-border">
        <div className="ada-container flex flex-wrap items-center justify-between gap-4 py-5">
          <p className="ada-t-caption text-text-3">{t("copyright", { year, brand: brand.name })}</p>
          <div className="flex flex-wrap items-center gap-3">
            <LanguageSwitcher className="border border-border-strong" />
            <ThemeSwitcher initial={theme} variant="labels" />
          </div>
        </div>
      </div>
    </footer>
  );
}
