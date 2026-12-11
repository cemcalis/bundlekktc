import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { DEFAULT_DISTRICT_ID } from "@/features/rehber/loaders";
import { prayerMeta, PrayerView as View } from "@/features/rehber/PrayerView";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/namaz-vakitleri">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const m = await prayerMeta(DEFAULT_DISTRICT_ID, locale);
  return buildMetadata({
    ...m,
    path: "/rehber/namaz-vakitleri",
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "namaz" },
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <View district={DEFAULT_DISTRICT_ID} locale={locale} />;
}
