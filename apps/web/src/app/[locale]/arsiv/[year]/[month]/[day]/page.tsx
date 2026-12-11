import { ChevronLeft, ChevronRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { HubView } from "@/features/hub/HubView";
import { loadArchiveHub } from "@/features/hub/loaders";
import { hubRobotsFor, parsePage } from "@/features/hub/paged";
import { Link } from "@/i18n/navigation";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 60;
type Props = PageProps<"/[locale]/arsiv/[year]/[month]/[day]">;

/** Strict YYYY/MM/DD -> ISO date, or null when it is not a real calendar day in the past/present. */
function parseDay(
  y: string,
  m: string,
  d: string,
): { iso: string; past: boolean; prev: string; next: string | null } | null {
  if (!/^\d{4}$/.test(y) || !/^\d{2}$/.test(m) || !/^\d{2}$/.test(d)) return null;
  const dt = new Date(Date.UTC(+y, +m - 1, +d));
  if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) return null;
  const iso = `${y}-${m}-${d}`;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Nicosia" }).format(new Date());
  if (iso > today) return null;
  const shift = (n: number) =>
    new Date(dt.getTime() + n * 86_400_000).toISOString().slice(0, 10).replaceAll("-", "/");
  return { iso, past: iso < today, prev: shift(-1), next: iso < today ? shift(1) : null };
}

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale, year, month, day } = await params;
  const p = parseDay(year, month, day);
  if (!p) return {};
  const page = parsePage((await searchParams).page);
  const l = await loadArchiveHub(p.iso, page, locale, p.past);
  return buildMetadata({
    seo: { ...l.meta.seo, robots: hubRobotsFor(page, l.items.length, l.meta.seo.robots) },
    path: l.meta.path,
    locale,
    page,
  });
}

export default async function ArchivePage({ params, searchParams }: Props) {
  const { locale, year, month, day } = await params;
  const p = parseDay(year, month, day);
  if (!p) notFound();
  setRequestLocale(asLocale(locale));
  const page = parsePage((await searchParams).page);
  const [l, nav, t] = await Promise.all([
    loadArchiveHub(p.iso, page, locale, p.past),
    getTranslations("Shell.nav"),
    getTranslations("Pages.hub"),
  ]);
  const link =
    "ada-press inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-border-strong px-4 text-sm font-semibold hover:bg-bg-sunken";
  return (
    <HubView
      locale={locale}
      meta={l.meta}
      kicker={t("archive")}
      crumbs={[
        { name: nav("home"), path: "/" },
        { name: l.meta.title, path: l.meta.path },
      ]}
      page={page}
      hasNext={!!l.nextCursor}
      articles={l.items}
      header={
        <nav aria-label={t("days")} className="flex flex-wrap gap-2">
          <Link href={`/arsiv/${p.prev}`} rel="prev" className={link}>
            <ChevronLeft aria-hidden className="size-4 rtl:-scale-x-100" />
            {t("prevDay")}
          </Link>
          {p.next ? (
            <Link href={`/arsiv/${p.next}`} rel="next" className={link}>
              {t("nextDay")}
              <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
            </Link>
          ) : null}
        </nav>
      }
    />
  );
}
