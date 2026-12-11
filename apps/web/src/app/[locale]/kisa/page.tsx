import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { KisaPage } from "@/features/kisa/KisaPage";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 60;
type Props = PageProps<"/[locale]/kisa">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Parity.kisa" });
  return buildMetadata({
    title: t("metaTitle"),
    description: t("metaDescription"),
    path: "/kisa",
    locale,
    indexable: true,
    seo: null,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <KisaPage locale={locale} />;
}
