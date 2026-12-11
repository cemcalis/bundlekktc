import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { WidgetsPage } from "@/features/growth/WidgetsPage";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/ayarlar/widget">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Growth.widgetsPage" });
  return buildMetadata({
    title: t("title"),
    description: t("meta"),
    path: "/ayarlar/widget",
    locale,
    noindex: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Growth.widgetsPage" });
  return (
    <PlainPage title={t("title")} lead={t("intro")} path="/ayarlar/widget" wide>
      <WidgetsPage />
    </PlainPage>
  );
}
