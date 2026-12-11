import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { PublisherForm } from "@/features/forms/PublisherForm";
import { LegalBody, legalDoc } from "@/features/legal/LegalPage";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/yayinci-basvuru">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.publisher" });
  return buildMetadata({
    title: t("title"),
    description: t("meta"),
    path: "/yayinci-basvuru",
    locale,
    indexable: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.publisher" });
  const { doc } = legalDoc("yayinci-basvuru", "tr");
  return (
    <PlainPage title={t("title")} path="/yayinci-basvuru" wide>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)]">
        <LegalBody doc={doc} />
        <PublisherForm />
      </div>
    </PlainPage>
  );
}
