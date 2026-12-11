import { notFound, permanentRedirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { DEFAULT_DISTRICT_ID, GUIDE_DISTRICTS, isDistrict } from "@/features/rehber/loaders";
import { pharmaciesMeta, PharmaciesView as View } from "@/features/rehber/PharmaciesView";
import { localizedPath } from "@/i18n/locales";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/nobetci-eczane/[ilce]">;

export function generateStaticParams() {
  return GUIDE_DISTRICTS.filter((d) => d.id !== DEFAULT_DISTRICT_ID).map((d) => ({ ilce: d.id }));
}

export async function generateMetadata({ params }: Props) {
  const { locale, ilce } = await params;
  if (!isDistrict(ilce)) return {};
  const m = await pharmaciesMeta(ilce, locale);
  return buildMetadata({
    ...m,
    path: `/rehber/nobetci-eczane/${ilce}`,
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "eczane" },
  });
}

export default async function Page({ params }: Props) {
  const { locale, ilce } = await params;
  setRequestLocale(asLocale(locale));
  if (!isDistrict(ilce)) notFound();
  if (ilce === DEFAULT_DISTRICT_ID) permanentRedirect(localizedPath("/rehber/nobetci-eczane", locale));
  return <View district={ilce} locale={locale} />;
}
