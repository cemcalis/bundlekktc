import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { AccountPanel } from "@/features/growth/AccountPanel";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/ayarlar/hesap">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Growth.accountPage" });
  return buildMetadata({
    title: t("title"),
    description: t("meta"),
    path: "/ayarlar/hesap",
    locale,
    noindex: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Growth.accountPage" });
  return (
    <PlainPage title={t("title")} path="/ayarlar/hesap" wide>
      <AccountPanel />
    </PlainPage>
  );
}
