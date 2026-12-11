import type { HomeFeed, StoryCard as StoryCardData } from "@ada/shared";
import { ArrowRight, Compass, Trophy, Zap } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { dailyBrief } from "@/components/retention/brief-math";
import { HomeShelvesMount } from "@/components/retention/HomeShelvesMount";
import { StoryCard } from "@/components/story/StoryCard";
import { ChipLink } from "@/components/ui/Chip";
import { ApiDownState } from "@/components/ui/States";
import { WelcomeMount } from "@/features/onboarding/WelcomeMount";
import { getEasyCopy } from "@/features/settings/easy-copy";
import { Link } from "@/i18n/navigation";
import { BriefingHomeCard } from "../briefing/BriefingHomeCard";
import { HomeTabs } from "../catalog/HomeTabs";
import { Section } from "../common/Section";
import { StoryGrid } from "../common/StoryGrid";
import { DistrictAsk } from "./DistrictAsk";
import { HighlightsCarousel } from "./HighlightsCarousel";
import { IslandNow } from "./IslandNow";
import { LabelChip } from "./LabelChip";
import { labelFor } from "./labels";
import { loadMostRead } from "./most-read";
import { loadOverview } from "./overview";

/** Latest cards rendered on the home page; the rest is one tap away in the daily archive (keeps the HTML + RSC payload small). */
const LATEST_ON_HOME = 12;

/** Today's date in the KKTC zone as YYYY/MM/DD (archive link target). */
function todayArchive(): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Nicosia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return p.replaceAll("-", "/");
}

function sectionStories(
  feed: HomeFeed,
  type: "breaking" | "highlights" | "popular" | "latest",
): StoryCardData[] {
  const s = feed.sections.find((x) => x.type === type);
  return s && "stories" in s ? s.stories : [];
}

function uniqueTopics(stories: StoryCardData[], max = 12) {
  const seen = new Map<string, StoryCardData["topics"][number]>();
  for (const s of stories) for (const t of s.topics) if (!seen.has(t.slug)) seen.set(t.slug, t);
  return [...seen.values()].slice(0, max);
}

export async function HomePage({ feed, locale }: { feed: HomeFeed | null; locale: string }) {
  const t = await getTranslations("Pages.home");
  const home = await getTranslations("Home");
  const feedT = await getTranslations("feed");
  const pg = await getTranslations("Ui.pagination");

  if (!feed) {
    return (
      <div className="ada-container py-10">
        <h1 className="sr-only">{home("title")}</h1>
        <ApiDownState />
      </div>
    );
  }

  const [overview, mostRead] = await Promise.all([loadOverview(locale), loadMostRead()]);
  const breaking = sectionStories(feed, "breaking");
  const highlights = sectionStories(feed, "highlights");
  const popular = sectionStories(feed, "popular");
  const latest = sectionStories(feed, "latest");
  const hero = highlights[0];
  const used = new Set([...breaking.slice(0, 1), ...highlights].map((s) => s.shortId));
  const latestFresh = latest.filter((s) => !used.has(s.shortId));
  const topics = uniqueTopics([...highlights, ...latest]);
  const easy = getEasyCopy(locale);
  // "Bugün": the five stories a reader can finish today (headlines only: a few hundred bytes of props).
  const brief = dailyBrief([highlights, popular, latestFresh]).map((s) => ({
    path: s.path,
    title: s.headline.text,
  }));

  return (
    <div className="ada-container flex flex-col gap-5 py-3 md:gap-10 md:py-6">
      <h1 className="sr-only">{home("title")}</h1>
      <WelcomeMount />

      <HomeTabs>
        {breaking[0] ? (
          <section aria-labelledby="home-breaking">
            <h2 id="home-breaking" className="sr-only">
              {t("breaking")}
            </h2>
            <StoryCard story={breaking[0]} variant="breaking" locale={locale} />
          </section>
        ) : null}

        {hero ? (
          <Section id="h-highlights" title={feedT("highlights")}>
            <HighlightsCarousel
              label={feedT("highlights")}
              items={highlights
                .slice(0, 6)
                .map((s, i) => (
                  <StoryCard
                    key={s.shortId}
                    story={s}
                    variant="hero"
                    locale={locale}
                    priority={i === 0}
                    className="h-full min-h-[280px] w-full md:min-h-[320px]"
                  />
                ))}
            />
          </Section>
        ) : null}

        <BriefingHomeCard locale={locale} />

        {/* returning readers only (client island, renders nothing on a first visit, below the fold) */}
        <HomeShelvesMount brief={brief} />

        {topics.length > 0 ? (
          <nav
            aria-label={t("topics")}
            className="-mx-4 hidden overflow-x-auto px-4 ada-no-scrollbar md:mx-0 md:block md:px-0"
          >
            <ul className="flex gap-2 md:flex-wrap">
              {topics.map((tp) => (
                <li key={tp.slug} className="shrink-0">
                  <ChipLink href={tp.path}>{tp.name}</ChipLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col gap-6 lg:col-span-8">
            <Section id="h-latest" title={feedT("latest")}>
              <StoryGrid
                stories={latestFresh.slice(0, LATEST_ON_HOME)}
                locale={locale}
                columns={2}
                growth
                priorityFirst={!hero}
                badgeFor={(s) => {
                  const k = labelFor(s, mostRead);
                  return k ? <LabelChip kind={k} locale={locale} /> : undefined;
                }}
              />
              {/* first visit only; it mounts after hydration, so it sits after the story list (below the first screen) to cause no layout shift (CLS) */}
              <DistrictAsk />
              <div className="flex flex-col items-center gap-3 pt-2 text-center">
                <p className="ada-t-body-sm text-text-3">{pg("endOfFeed")}</p>
                <Link
                  href={`/arsiv/${todayArchive()}`}
                  className="ada-press inline-flex min-h-11 items-center gap-2 rounded-pill border border-border-strong px-5 text-sm font-semibold hover:bg-bg-sunken"
                >
                  {pg("older")}
                  <ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" />
                </Link>
                {/* caught-up state: calm next steps instead of a dead end (static links, no JS) */}
                <div className="mt-4 flex w-full max-w-md flex-col gap-2 text-start">
                  <p className="ada-t-label text-center">{easy.caught}</p>
                  {[
                    { href: "/oyunlar", label: easy.games, icon: <Trophy aria-hidden className="size-5" /> },
                    { href: "/rehber", label: easy.guide, icon: <Compass aria-hidden className="size-5" /> },
                    { href: "/kisa", label: easy.brief, icon: <Zap aria-hidden className="size-5" /> },
                  ].map((a) => (
                    <Link
                      key={a.href}
                      href={a.href}
                      className="ada-press flex min-h-12 items-center gap-3 rounded-lg ada-card px-4 py-2 font-semibold"
                    >
                      <span className="text-brand">{a.icon}</span>
                      <span className="min-w-0 flex-1">{a.label}</span>
                      <ArrowRight aria-hidden className="size-4 text-text-3 rtl:-scale-x-100" />
                    </Link>
                  ))}
                </div>
              </div>
            </Section>
          </div>

          <aside aria-label={t("aside")} className="flex flex-col gap-6 lg:col-span-4">
            {popular.length > 0 ? (
              <Section id="h-popular" title={feedT("popular")}>
                <ol className="flex flex-col divide-y divide-border rounded-lg ada-card px-3 shadow-e1">
                  {popular.slice(0, 6).map((s, i) => (
                    <li key={s.shortId} className="py-3">
                      <StoryCard story={s} variant="list-row" rank={i + 1} locale={locale} />
                    </li>
                  ))}
                </ol>
              </Section>
            ) : null}
            <IslandNow overview={overview} locale={locale} />
          </aside>
        </div>
      </HomeTabs>
    </div>
  );
}
