import { DISTRICTS, type HomeFeed, type HomeSection, KKTC_TIME_ZONE, type StoryCard } from "@ada/shared";
import { electionBannerOf, type FeedEnv } from "./ctx";
import { buildStoryCards } from "./mapper";
import { followReasons, listStories } from "./queries";
import { StorySeen } from "./seen";

const kktcDate = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: KKTC_TIME_ZONE }).format(new Date(ms));

function digestSection(env: FeedEnv): HomeSection | null {
  const today = kktcDate(env.now);
  const row = env.sqlite
    .prepare(
      "SELECT date, edition, items FROM digests WHERE state = 'published' AND date <= ? ORDER BY date DESC, edition DESC LIMIT 1",
    )
    .get(today) as { date: string; edition: "morning" | "evening"; items: string } | undefined;
  if (!row) return null;
  // show at most the last 2 days
  if (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${row.date}T00:00:00Z`) > 2 * 86_400_000) return null;
  const items = JSON.parse(row.items) as unknown[];
  return {
    type: "digest",
    id: `digest-${row.edition}`,
    title: env.t("feed.digest"),
    edition: row.edition,
    date: row.date,
    itemCount: items.length,
    path: `/ozet/${row.date}/${row.edition === "morning" ? "sabah" : "aksam"}`,
  };
}

/** Home ("Akış"): breaking, highlights, digest, services, popular, district, latest. Order decided here. */
export function buildHome(env: FeedEnv, q: { region: "kktc" | "tr" | "world"; district?: string }): HomeFeed {
  const sections: HomeSection[] = [];
  // one story, one place: every shelf draws from the same seen-set, in section order
  const seen = new StorySeen(env);
  const shelf = (scope: Parameters<typeof listStories>[1], limit: number) =>
    listStories(env, scope, { limit }, { seen, noSession: true }).rows;
  const reasonsOf = (rows: Parameters<typeof followReasons>[1]) => followReasons(env, rows);
  const cards = (rows: Parameters<typeof buildStoryCards>[1]) =>
    buildStoryCards(env, rows, { reasons: reasonsOf(rows) });

  const breaking = shelf({ region: q.region, breaking: true }, 5);
  if (breaking.length > 0)
    sections.push({
      type: "breaking",
      id: "breaking",
      title: env.t("feed.breaking"),
      stories: cards(breaking),
    });

  let hi = shelf({ region: q.region, featured: true }, 6);
  if (hi.length === 0) hi = shelf({ region: q.region, sort: "popular", windowMs: 36 * 3_600_000 }, 6);
  if (hi.length > 0)
    sections.push({
      type: "highlights",
      id: "highlights",
      title: env.t("feed.highlights"),
      stories: cards(hi),
    });

  const digest = digestSection(env);
  if (digest) sections.push(digest);

  sections.push({
    type: "services",
    id: "services",
    title: env.t("tab.rehber"),
    tiles: ["weather", "fx", "gold", "prayer", "pharmacy", "holidays", "emergency"],
  });

  if (q.district) {
    const d = DISTRICTS.find((x) => x.id === q.district);
    const rows = shelf({ region: q.region, district: q.district }, 6);
    if (d && rows.length > 0) {
      sections.push({
        type: "district",
        id: `district-${d.id}`,
        title: env.locale === "tr" ? `${d.tr} haberleri` : `${d.en} news`,
        district: d.id as never,
        stories: cards(rows),
      });
    }
  }

  const pop = shelf({ region: q.region, sort: "popular" }, 8);
  if (pop.length > 0)
    sections.push({ type: "popular", id: "popular", title: env.t("feed.popular"), stories: cards(pop) });

  const latest = listStories(env, { region: q.region, district: undefined }, { limit: 20 }, { seen });
  sections.push({
    type: "latest",
    id: "latest",
    title: env.t("feed.latest"),
    stories: cards(latest.rows) as StoryCard[],
    nextCursor: latest.nextCursor,
  });

  return {
    generatedAt: new Date(Math.floor(env.now / 30_000) * 30_000).toISOString(),
    region: q.region,
    district: (q.district as HomeFeed["district"]) ?? null,
    electionBanner: electionBannerOf(env),
    sections,
  };
}
