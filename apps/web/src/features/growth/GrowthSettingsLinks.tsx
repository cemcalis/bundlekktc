import { Smartphone, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Entry points from Ayarlar to the Hesap and Widget'lar pages. */
export function GrowthSettingsLinks() {
  const t = useTranslations("Growth");
  const items = [
    { href: "/ayarlar/hesap", icon: UserRound, label: t("accountPage.title"), hint: t("accountPage.b3") },
    {
      href: "/ayarlar/widget",
      icon: Smartphone,
      label: t("widgetsPage.title"),
      hint: t("widgetsPage.intro"),
    },
  ] as const;
  return (
    <section className="flex flex-col gap-3 border-b border-border py-5">
      <ul className="flex flex-col gap-2">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              className="ada-press ada-card flex min-h-14 items-center gap-3 rounded-lg px-4 py-2"
            >
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-soft-text">
                <i.icon aria-hidden className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="ada-t-label block">{i.label}</span>
                <span className="ada-t-caption block truncate text-text-3">{i.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
