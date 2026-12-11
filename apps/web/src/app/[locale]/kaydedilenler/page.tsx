import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { SavedList } from "@/features/profile/SavedList";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/kaydedilenler">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.me" });
  return buildMetadata({
    title: t("savedTitle"),
    description: t("savedMeta"),
    path: "/kaydedilenler",
    locale,
    noindex: true,
    seo: null,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.me" });
  return (
    <PlainPage title={t("savedTitle")} lead={t("savedMeta")} path="/kaydedilenler">
      <SavedList />
    </PlainPage>
  );
}
