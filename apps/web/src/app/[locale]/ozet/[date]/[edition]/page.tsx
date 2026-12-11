import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { DigestPage, EDITION_SLUG, loadDigest, slugEdition } from "@/features/digest/DigestPage";
import { longDate } from "@/features/rehber/loaders";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/ozet/[date]/[edition]">;
const valid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

export async function generateMetadata({ params }: Props) {
  const { locale, date, edition: slug } = await params;
  const edition = slugEdition(slug);
  if (!edition || !valid(date)) return {};
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.ozet" });
  const res = await loadDigest(date, edition, locale);
  return buildMetadata({
    title: res.ok ? res.data.title : `${t("title")} ${longDate(date, locale)}`,
    description: t("metaDesc", { date: longDate(date, locale), edition: t(edition) }),
    path: `/ozet/${date}/${EDITION_SLUG[edition]}`,
    locale,
    indexable: res.ok,
    og: { kind: "rehber", id: "gunluk" },
  });
}

export default async function Page({ params }: Props) {
  const { locale, date, edition: slug } = await params;
  setRequestLocale(asLocale(locale));
  const edition = slugEdition(slug);
  if (!edition || !valid(date)) notFound();
  return <DigestPage date={date} edition={edition} locale={locale} />;
}
