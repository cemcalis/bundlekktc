import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { LegalPage, legalMetadataInput } from "@/features/legal/LegalPage";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/icerik-kaldirma-ve-telif">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return buildMetadata({
    ...legalMetadataInput("icerik-kaldirma-ve-telif", locale),
    path: "/icerik-kaldirma-ve-telif",
    locale,
    indexable: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <LegalPage slug="icerik-kaldirma-ve-telif" locale={locale} />;
}
