import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { GamesHub } from "@/features/games/GamesHub";
import { gamesLang, gamesStrings } from "@/features/games/i18n";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/oyunlar">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const s = gamesStrings(gamesLang(locale), locale);
  return buildMetadata({
    title: s.hubTitle,
    description: s.hubMeta,
    path: "/oyunlar",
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
    <div className="ada-container py-8">
      <header className="mb-6 max-w-2xl">
        <h1 className="ada-t-h1">{s.hubTitle}</h1>
        <p className="ada-t-body-lg mt-2 text-text-2">{s.hubIntro}</p>
      </header>
      <GamesHub />
    </div>
  );
}
