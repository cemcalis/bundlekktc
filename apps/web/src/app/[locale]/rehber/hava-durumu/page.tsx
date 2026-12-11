import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { DEFAULT_DISTRICT_ID } from "@/features/rehber/loaders";
import { WeatherView as View, weatherMeta } from "@/features/rehber/WeatherView";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/hava-durumu">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const m = await weatherMeta(DEFAULT_DISTRICT_ID, locale);
  return buildMetadata({
    ...m,
    path: "/rehber/hava-durumu",
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "hava" },
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <View district={DEFAULT_DISTRICT_ID} locale={locale} />;
}
