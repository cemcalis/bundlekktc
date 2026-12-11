import { CATEGORY_SLUGS } from "@ada/shared";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { SEARCH_TYPES, SearchPage, type SearchType } from "@/features/search/SearchPage";
import { REVALIDATE } from "@/lib/api/cache";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { buildMetadata } from "@/lib/seo/metadata";

/** Search results are per query: render on demand, never prerendered. */
export const dynamic = "force-dynamic";
type Props = PageProps<"/[locale]/arama">;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 120) ?? "";

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  const q = one((await searchParams).q);
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Pages.search" });
  return buildMetadata({
    title: q ? t("resultsFor", { q }) : t("title"),
    description: t("description"),
    path: "/arama",
    locale,
    noindex: true,
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const sp = await searchParams;
  const q = one(sp.q);
  const typeRaw = one(sp.type) as SearchType;
  const type: SearchType = SEARCH_TYPES.includes(typeRaw) ? typeRaw : "all";
  const catRaw = one(sp.category);
  const category = (CATEGORY_SLUGS as readonly string[]).includes(catRaw) ? catRaw : undefined;
  const api = serverApi({ revalidate: REVALIDATE.search, locale });
  const [res, topics] = await Promise.all([
    q
      ? settle(api.search({ q, type, ...(category ? { category: category as never } : {}), limit: 18 }))
      : Promise.resolve(null),
    q ? Promise.resolve(null) : settle(api.topics()),
  ]);
  return (
    <SearchPage
      q={q}
      type={type}
      category={category}
      results={res?.ok ? res.data : null}
      failed={!!res && !res.ok}
      topics={topics?.ok ? topics.data.items : []}
      locale={locale}
    />
  );
}
