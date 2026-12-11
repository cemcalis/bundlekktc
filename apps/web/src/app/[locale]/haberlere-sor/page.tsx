import { getTranslations, setRequestLocale } from "next-intl/server";
import { AskForm } from "@/features/ask/AskForm";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/haberlere-sor">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.ask" });
  return buildMetadata({
    title: t("title"),
    description: t("meta"),
    path: "/haberlere-sor",
    locale,
    noindex: true,
    seo: null,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.ask" });
  return (
    <PlainPage title={t("title")} lead={t("lead")} path="/haberlere-sor">
      <AskForm />
    </PlainPage>
  );
}
