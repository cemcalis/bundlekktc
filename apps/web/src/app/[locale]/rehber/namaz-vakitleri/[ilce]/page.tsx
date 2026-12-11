import { notFound, permanentRedirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { DEFAULT_DISTRICT_ID, GUIDE_DISTRICTS, isDistrict } from "@/features/rehber/loaders";
import { prayerMeta, PrayerView as View } from "@/features/rehber/PrayerView";
import { localizedPath } from "@/i18n/locales";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/namaz-vakitleri/[ilce]">;

export function generateStaticParams() {
  return GUIDE_DISTRICTS.filter((d) => d.id !== DEFAULT_DISTRICT_ID).map((d) => ({ ilce: d.id }));
}

export async function generateMetadata({ params }: Props) {
  const { locale, ilce } = await params;
  if (!isDistrict(ilce)) return {};
  const m = await prayerMeta(ilce, locale);
  return buildMetadata({
    ...m,
    path: `/rehber/namaz-vakitleri/${ilce}`,
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "namaz" },
  });
}

export default async function Page({ params }: Props) {
  const { locale, ilce } = await params;
  setRequestLocale(asLocale(locale));
  if (!isDistrict(ilce)) notFound();
  if (ilce === DEFAULT_DISTRICT_ID) permanentRedirect(localizedPath("/rehber/namaz-vakitleri", locale));
  return <View district={ilce} locale={locale} />;
}
