import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { outagesMeta, OutagesView as View } from "@/features/rehber/OutagesView";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/kesintiler-ulasim">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const m = await outagesMeta(locale);
  return buildMetadata({
    ...m,
    path: "/rehber/kesintiler-ulasim",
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
