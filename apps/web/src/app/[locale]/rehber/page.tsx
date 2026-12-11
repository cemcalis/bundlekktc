import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { RehberHub } from "@/features/rehber/HubView";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber" });
  return buildMetadata({
    title: t("hubTitle"),
    description: t("hubMeta"),
    path: "/rehber",
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "gunluk" },
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <RehberHub locale={locale} />;
}
