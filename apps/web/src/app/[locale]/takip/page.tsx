import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { FollowingList } from "@/features/profile/FollowingList";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/takip">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.me" });
  return buildMetadata({
    title: t("followTitle"),
    description: t("followMeta"),
    path: "/takip",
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
    <PlainPage title={t("followTitle")} lead={t("followMeta")} path="/takip">
      <FollowingList />
    </PlainPage>
  );
}
