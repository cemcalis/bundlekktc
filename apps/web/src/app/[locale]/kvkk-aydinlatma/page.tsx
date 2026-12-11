import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { LegalPage, legalMetadataInput } from "@/features/legal/LegalPage";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/kvkk-aydinlatma">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return buildMetadata({
    ...legalMetadataInput("kvkk-aydinlatma", locale),
    path: "/kvkk-aydinlatma",
    locale,
    indexable: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <LegalPage slug="kvkk-aydinlatma" locale={locale} />;
}
