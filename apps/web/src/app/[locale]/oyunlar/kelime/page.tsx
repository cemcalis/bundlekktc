import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { gamesLang, gamesStrings } from "@/features/games/i18n";
import { KelimeGame } from "@/features/games/KelimeGame";
import { breadcrumbNode, JsonLd } from "@/lib/seo";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/oyunlar/kelime">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const s = gamesStrings(gamesLang(locale), locale);
  return buildMetadata({
    title: `${s.g.kelime.name} | ${s.hubTitle}`,
    description: `${s.g.kelime.tag}. ${s.hubMeta}`,
    path: "/oyunlar/kelime",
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
              { name: s.g.kelime.name, path: "/oyunlar/kelime" },
            ],
            locale,
          ),
        ]}
      />
      <KelimeGame />
    </>
  );
}
