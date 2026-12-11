import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

export interface Crumb {
  name: string;
  path: string;
}

/** Visible breadcrumb trail (`aria-label`, last item `aria-current`). JSON-LD is built by pages from the same items. */
export function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  const t = useTranslations("Ui.breadcrumbs");
  if (items.length === 0) return null;
  return (
    <nav aria-label={t("label")} className={cn("ada-hide-easy", className)}>
      <ol className="ada-t-caption flex flex-wrap items-center gap-x-1.5 gap-y-1 text-text-2">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={c.path} className="flex min-w-0 max-w-full items-center gap-1.5">
              {last ? (
                <span aria-current="page" className="min-w-0 max-w-[40ch] truncate font-semibold text-text-1">
                  {c.name}
                </span>
              ) : (
                <Link
                  href={c.path}
                  className="inline-flex min-h-11 items-center hover:text-text-1 hover:underline underline-offset-4"
                >
                  {c.name}
                </Link>
              )}
              {!last ? (
                <ChevronRight aria-hidden className={cn("size-3.5 text-text-3 rtl:-scale-x-100")} />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** schema.org BreadcrumbList for the same items. `baseUrl` has no trailing slash. */
export function breadcrumbJsonLd(items: Crumb[], baseUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: `${baseUrl}${c.path}`,
    })),
  };
}
