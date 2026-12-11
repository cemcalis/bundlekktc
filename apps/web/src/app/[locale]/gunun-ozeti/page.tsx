import { placeName } from "@ada/shared";
import { DISTRICTS } from "@ada/shared";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { ChipLink } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/States";
import { type BriefingLabels, BriefingView } from "@/features/briefing/BriefingView";
import { loadBriefing } from "@/features/briefing/load";
import { asLocale } from "@/features/common/locale";
import { longDate } from "@/features/rehber/loaders";
import { Hero3D } from "@/features/visual3d/Hero3D";
import { Link } from "@/i18n/navigation";
import { buildMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";
type Props = PageProps<"/[locale]/gunun-ozeti">;

const TOWNS = DISTRICTS.filter((d) => d.kind === "district");
const pickDistrict = (v: string | string[] | undefined): string | undefined => {
  const s = Array.isArray(v) ? v[0] : v;
  return s && TOWNS.some((d) => d.id === s) ? s : undefined;
};

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Briefing" });
  // Changes every edition: kept out of the index, the dated /ozet pages are the indexable archive.
  return buildMetadata({
    title: t("metaTitle"),
    description: t("metaDesc"),
    path: "/gunun-ozeti",
    locale,
    indexable: false,
  });
}

/** Günün Özeti: ranked stories with 2-sentence summaries and an on-device audio player (Web Speech API). */
export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const lc = asLocale(locale);
  const district = pickDistrict((await searchParams).district);
  const t = await getTranslations({ locale: lc, namespace: "Briefing" });
  const nav = await getTranslations({ locale: lc, namespace: "Shell.nav" });
  const res = await loadBriefing(locale, { district });
  const crumbs = [
    { name: nav("home"), path: "/" },
    { name: t("title"), path: "/gunun-ozeti" },
  ];

  const scope = (
    <nav
      aria-label={t("scopeLabel")}
      className="-mx-4 overflow-x-auto px-4 ada-no-scrollbar md:mx-0 md:px-0 in-data-[easy=1]:hidden"
    >
      <ul className="flex gap-2 md:flex-wrap">
        <li className="shrink-0">
          <ChipLink href="/gunun-ozeti" selected={!district}>
            {t("scopeAll")}
          </ChipLink>
        </li>
        {TOWNS.map((d) => (
          <li key={d.id} className="shrink-0">
            <ChipLink href={`/gunun-ozeti?district=${d.id}`} selected={district === d.id}>
              {placeName(lc, d)}
            </ChipLink>
          </li>
        ))}
      </ul>
    </nav>
  );

  if (!res.ok) {
    return (
      <div className="ada-container flex flex-col gap-6 py-6 md:py-10">
        <Breadcrumbs items={crumbs} />
        <h1 className="ada-t-h1">{t("title")}</h1>
        {scope}
        <EmptyState
          title={t("unavailable")}
          text={t("unavailableText")}
          action={
            <Link
              href="/"
              className="ada-press inline-flex min-h-11 items-center rounded-pill border border-border-strong px-4 font-semibold text-text-1 no-underline"
            >
              {t("latest")}
            </Link>
          }
        />
      </div>
    );
  }
  const b = res.data;
  const minutes = Math.max(1, Math.round(b.estimatedSeconds / 60));
  const labels: BriefingLabels = {
    aiLabel: b.aiLabel,
    player: t("playerLabel"),
    play: t("play"),
    pause: t("pause"),
    replay: t("replay"),
    prev: t("prev"),
    next: t("next"),
    speed: t("speed", { value: "{value}" }),
    voice: t("voice"),
    goTo: t("goTo", { n: "{n}" }),
    storyOf: t("storyOf", { current: "{current}", total: "{total}" }),
    intro: t("intro"),
    outro: t("outro"),
    time: t("time", { elapsed: "{elapsed}", total: "{total}" }),
    progress: t("progress"),
    noSpeech: t("noSpeech"),
    noVoice: t("noVoice"),
    stories: t("stories"),
    openStory: t("openStory"),
    sourceNote: t("sourceNote"),
    sourcesMore: t("sourcesMore", { count: "{count}" }),
    nowReading: t("nowReading"),
    aiNote: t("aiNote"),
    count: t("count", { count: b.items.length, minutes }),
    edition: t(`edition.${b.edition}`),
  };
  return (
    <div className="ada-container flex flex-col gap-6 py-6 md:gap-8 md:py-10">
      <Breadcrumbs items={crumbs} />
      <header className="flex items-center justify-between gap-8">
        <div className="flex max-w-[68ch] flex-col gap-2">
          <p className="ada-t-caption text-text-2">{`${t(`edition.${b.edition}`)}, ${longDate(b.date, locale)}`}</p>
          <h1 className="ada-t-h1 text-balance">{b.title}</h1>
          <p className="ada-t-body text-text-2">{labels.count}</p>
        </div>
        <Hero3D className="hidden shrink-0 md:block" size="12rem" />
      </header>
      {scope}
      <BriefingView briefing={b} locale={locale} labels={labels} />
    </div>
  );
}
