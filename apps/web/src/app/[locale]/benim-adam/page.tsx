import { setRequestLocale } from "next-intl/server";
import { getCopy } from "@/features/catalog/copy";
import { MyAdaView } from "@/features/catalog/MyAdaView";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/benim-adam">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const c = getCopy(locale);
  return buildMetadata({
    title: c.myTitle,
    description: c.myMeta,
    path: "/benim-adam",
    locale,
    noindex: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const c = getCopy(locale);
  return (
    <PlainPage title={c.myTitle} lead={c.myLead} path="/benim-adam" wide>
      <MyAdaView />
    </PlainPage>
  );
}
