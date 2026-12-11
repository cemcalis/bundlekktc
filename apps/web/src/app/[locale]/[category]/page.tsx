import { CATEGORIES, isCategorySlug } from "@ada/shared";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChipLink } from "@/components/ui/Chip";
import { asLocale } from "@/features/common/locale";
import { HubView } from "@/features/hub/HubView";
import { loadCategoryHub } from "@/features/hub/loaders";
import { hubRobotsFor, parsePage } from "@/features/hub/paged";
import { FollowButton } from "@/features/profile/FollowButton";
import { categoryLabel } from "@/lib/categories";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 60;

type Props = PageProps<"/[locale]/[category]">;

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale, category } = await params;
  if (!isCategorySlug(category)) return {};
  const page = parsePage((await searchParams).page);
  const l = await loadCategoryHub(category, page, locale);
  return buildMetadata({
    seo: { ...l.meta.seo, robots: hubRobotsFor(page, l.items.length, l.meta.seo.robots) },
    path: l.meta.path,
    locale,
    page,
    og: { kind: "category", id: category },
  });
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale, category } = await params;
  if (!isCategorySlug(category)) notFound();
  setRequestLocale(asLocale(locale));
  const page = parsePage((await searchParams).page);
  const [l, nav, t] = await Promise.all([
    loadCategoryHub(category, page, locale),
    getTranslations("Shell.nav"),
    getTranslations("Pages.hub"),
  ]);
  const topics = new Map<string, { slug: string; name: string; path: string }>();
  for (const s of l.items) for (const tp of s.topics) topics.set(tp.slug, tp);
  return (
    <HubView
      locale={locale}
      meta={l.meta}
      header={<FollowButton kind="category" refId={category} className="w-fit" />}
      kicker={t("category")}
      crumbs={[
        { name: nav("home"), path: "/" },
        { name: l.meta.title, path: l.meta.path },
      ]}
      page={page}
      hasNext={!!l.nextCursor}
      stories={l.items}
      related={
        <nav
          aria-label={t("related")}
          className="-mx-4 overflow-x-auto px-4 ada-no-scrollbar md:mx-0 md:px-0"
        >
          <ul className="flex gap-2 md:flex-wrap">
            {[...topics.values()].slice(0, 8).map((tp) => (
              <li key={tp.slug} className="shrink-0">
                <ChipLink href={tp.path}>{tp.name}</ChipLink>
              </li>
            ))}
            {CATEGORIES.filter((c) => c.slug !== category).map((c) => (
              <li key={c.slug} className="shrink-0">
                <ChipLink href={`/${c.slug}`}>{categoryLabel(c.slug, locale)}</ChipLink>
              </li>
            ))}
          </ul>
        </nav>
      }
    />
  );
}
