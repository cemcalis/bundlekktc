import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { fxMeta, FxGoldView as View } from "@/features/rehber/FxGoldView";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/doviz-altin">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const m = await fxMeta(locale);
  return buildMetadata({
    ...m,
    path: "/rehber/doviz-altin",
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "doviz" },
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <View locale={locale} />;
}
