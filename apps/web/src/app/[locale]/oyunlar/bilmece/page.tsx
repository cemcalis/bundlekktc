import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { BilmeceGame } from "@/features/games/BilmeceGame";
import { gamesLang, gamesStrings } from "@/features/games/i18n";
import { breadcrumbNode, JsonLd } from "@/lib/seo";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/oyunlar/bilmece">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const s = gamesStrings(gamesLang(locale), locale);
  return buildMetadata({
    title: `${s.g.bilmece.name} | ${s.hubTitle}`,
    description: `${s.g.bilmece.tag}. ${s.hubMeta}`,
    path: "/oyunlar/bilmece",
    locale,
    indexable: true,
    alternatesAll: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const s = gamesStrings(gamesLang(locale), locale);
  return (
    <>
      <JsonLd
        nodes={[
          breadcrumbNode(
            [
              { name: s.hubTitle, path: "/oyunlar" },
              { name: s.g.bilmece.name, path: "/oyunlar/bilmece" },
            ],
            locale,
          ),
        ]}
      />
      <BilmeceGame />
    </>
  );
}
