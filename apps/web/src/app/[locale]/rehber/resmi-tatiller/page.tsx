import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { holidaysMeta, HolidaysView as View } from "@/features/rehber/HolidaysView";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/resmi-tatiller">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const m = await holidaysMeta(locale);
  return buildMetadata({
    ...m,
    path: "/rehber/resmi-tatiller",
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "gunluk" },
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <View locale={locale} />;
}
