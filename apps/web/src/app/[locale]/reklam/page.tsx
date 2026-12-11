import { brand } from "@ada/shared";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { CompanyPage } from "@/features/company/CompanyPage";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/reklam">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Company.advertise" });
  return buildMetadata({
    title: t("title"),
    description: t("metaDesc", { brand: brand.name }),
    path: "/reklam",
    locale,
    indexable: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <CompanyPage kind="advertise" />;
}
