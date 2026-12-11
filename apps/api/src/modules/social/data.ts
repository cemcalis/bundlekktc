import {
  articlePath,
  brand,
  CATEGORIES,
  type CategorySlug,
  createTranslator,
  effectiveSourcePolicy,
  type SourceConfig,
  storyPath,
} from "@ada/shared";
import { canUseImage } from "../content/policy";
import type { FeedEnv } from "../feed/ctx";
import { findArticle, findStory } from "../feed/detail";
import { buildArticleCards, buildStoryCards, type StoryRow } from "../feed/mapper";
import { shortLinkFor } from "./links";
import { autopostCheck } from "./policy";
import { kktcHm, kktcLongDate, kktcWhen } from "./time";
import type { CardData, LoadedStory, SocialDeps } from "./types";

export const feedEnvOf = (deps: SocialDeps): FeedEnv => ({
  sqlite: deps.db.sqlite,
  config: deps.config,
  t: createTranslator("tr"),
  locale: "tr",
  now: deps.clock.now(),
  profile: null,
});

export const catLabel = (slug: string): string => CATEGORIES.find((c) => c.slug === slug)?.tr ?? slug;
export const catLabelEn = (slug: string): string => CATEGORIES.find((c) => c.slug === slug)?.en ?? slug;
export const displayLink = (code: string) => `${brand.domain}/l/${code}`;

export type Purpose = "og" | "social";

function parseConfig(raw: unknown): SourceConfig | null {
  try {
    return (typeof raw === "string" ? JSON.parse(raw) : raw) as SourceConfig;
  } catch {
    return null;
  }
}

function storySources(deps: SocialDeps, storyId: string): SourceConfig[] {
  const rows = deps.db.sqlite
    .prepare(
      `SELECT DISTINCT s.id, s.config FROM story_articles sa JOIN articles a ON a.id = sa.article_id
       JOIN sources s ON s.id = a.source_id WHERE sa.story_id = ? AND a.state = 'visible'`,
    )
    .all(storyId) as { id: string; config: string }[];
  return rows.map((r) => parseConfig(r.config)).filter((c): c is SourceConfig => !!c);
}

/** The photo slot may hold a publisher image only when policy allows it for this purpose (never otherwise). */
function photoFor(
  deps: SocialDeps,
  articleId: string | null,
  sensitive: string | null,
  purpose: Purpose,
): { imageId: string | null; credit: string | null } {
  if (!articleId || sensitive) return { imageId: null, credit: null };
  const src = deps.db.sqlite
    .prepare("SELECT s.config, s.name FROM articles a JOIN sources s ON s.id = a.source_id WHERE a.id = ?")
    .get(articleId) as { config: string; name: string } | undefined;
  const cfg = src ? parseConfig(src.config) : null;
  if (!cfg || !canUseImage(effectiveSourcePolicy(cfg), purpose)) return { imageId: null, credit: null };
  const img = deps.db.sqlite
    .prepare(
      `SELECT id, credit FROM article_images WHERE article_id = ? AND allowed = 1 AND purged_at IS NULL
       ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
    )
    .get(articleId) as { id: string; credit: string | null } | undefined;
  return img ? { imageId: img.id, credit: src?.name ?? null } : { imageId: null, credit: null };
}

export function loadStory(deps: SocialDeps, ref: string, purpose: Purpose): LoadedStory | null {
  const env = feedEnvOf(deps);
  const found = findStory(env, ref);
  if (found.kind !== "ok") return null;
  const row = found.row as StoryRow;
  const card = buildStoryCards(env, [row])[0];
  if (!card) return null;
  const sources = storySources(deps, row.id);
  const ph = photoFor(deps, row.lead_article_id, row.sensitive_class, purpose);
  const breaking = card.flags.breaking;
  const first = card.firstReporter ?? card.sources[0];
  const when = breaking
    ? kktcHm(Date.parse(row.breaking_at ?? card.updatedAt))
    : kktcWhen(card.updatedAt, env.now);
  const link = shortLinkFor(
    deps,
    { kind: "story", id: card.shortId, path: storyPath(card.slug, card.shortId) },
    "card",
  );
  const summary = card.flags.sensitive ? "" : card.teaser;
  return {
    data: {
      id: card.id,
      cat: card.category,
      headline: card.headline.text,
      summary,
      source: first?.name ?? "",
      time: when,
      sourceCount: card.sourceCount,
      link: displayLink(link.code),
      photo: null,
      fx: 0.5,
      fy: 0.4,
      ai: card.flags.hasAiSummary && summary.length > 0,
      breaking,
    },
    storyId: row.id,
    shortId: card.shortId,
    slug: card.slug,
    breaking,
    sources,
    photoImageId: ph.imageId,
    photoCredit: ph.credit,
    districts: card.districts,
    category: card.category,
    row,
    updatedAt: card.updatedAt,
  };
}

export interface LoadedArticle {
  data: CardData;
  photoImageId: string | null;
  updatedAt: string;
  category: string;
  shortId: string;
  slug: string;
}
export function loadArticle(deps: SocialDeps, ref: string, purpose: Purpose): LoadedArticle | null {
  const env = feedEnvOf(deps);
  const found = findArticle(env, ref);
  if (found.kind !== "ok") return null;
  const row = found.row;
  const card = buildArticleCards(env, [row])[0];
  if (!card) return null;
  const ph = photoFor(deps, row.id, row.sensitive_class, purpose);
  const link = shortLinkFor(
    deps,
    {
      kind: "article",
      id: row.short_id,
      path: articlePath(row.category as CategorySlug, row.slug, row.short_id),
    },
    "card",
  );
  const c = card as unknown as {
    headline: { text: string };
    teaser?: string;
    excerpt?: string;
    source?: { name: string };
  };
  return {
    data: {
      id: row.id,
      cat: row.category,
      headline: c.headline?.text ?? row.title,
      summary: row.sensitive_class ? "" : (c.teaser ?? c.excerpt ?? ""),
      source: c.source?.name ?? row.src_name,
      time: kktcWhen(row.published_at, env.now),
      sourceCount: 1,
      link: displayLink(link.code),
      photo: null,
      ai: false,
      breaking: false,
    },
    photoImageId: ph.imageId,
    updatedAt: row.updated_at,
    category: row.category,
    shortId: row.short_id,
    slug: row.slug,
  };
}

// ------------------------------------------------------------------ hubs (category, rehber)
export interface HubData {
  cat: string;
  title: string;
  subtitle: string;
  link: string;
}
const REHBER_TITLES: Record<string, [string, string]> = {
  gunluk: ["Bugün KKTC’de", "Hava, döviz ve nöbetçi eczaneler tek kartta"],
  hava: ["Hava durumu", "Lefkoşa, Girne, Gazimağusa ve Güzelyurt"],
  doviz: ["Döviz ve altın", "Günün kurları, kaynağıyla birlikte"],
  eczane: ["Nöbetçi eczaneler", "İlçe ilçe güncel liste"],
  namaz: ["Namaz vakitleri", "Bölgenize göre günlük vakitler"],
};
export const REHBER_KINDS = Object.keys(REHBER_TITLES);
export function hubForCategory(deps: SocialDeps, slug: string): HubData | null {
  if (!CATEGORIES.some((c) => c.slug === slug)) return null;
  const l = shortLinkFor(deps, { kind: "category", id: slug, path: `/${slug}` }, "card");
  return {
    cat: slug,
    title: catLabel(slug),
    subtitle: `${brand.name} ${catLabel(slug)} haberleri: tek yerde, kaynaklarıyla`,
    link: displayLink(l.code),
  };
}
export function hubForRehber(deps: SocialDeps, kind: string): HubData | null {
  const t = REHBER_TITLES[kind];
  if (!t) return null;
  const l = shortLinkFor(
    deps,
    { kind: "services", id: kind, path: kind === "gunluk" ? "/rehber" : `/rehber/${kind}` },
    "card",
  );
  return { cat: "yasam", title: t[0], subtitle: t[1], link: displayLink(l.code) };
}

// ------------------------------------------------------------------ services card data (service_snapshots)
export interface ServicesData {
  date: string;
  updated: string;
  sourceNote: string;
  link: string;
  weather: { city: string; t: number; icon: string }[];
  fx: { k: string; v: string; d: number }[];
  pharmacies: { d: string; n: string; p: string }[];
}
const ICON_BY_COND: Record<string, string> = {
  clear: "Sun",
  "partly-cloudy": "CloudSun",
  cloudy: "Cloud",
  fog: "CloudFog",
  drizzle: "CloudDrizzle",
  rain: "CloudRain",
  thunder: "CloudLightning",
  snow: "Snowflake",
  wind: "Wind",
};
const CITY: Record<string, string> = {
  lefkosa: "Lefkoşa",
  girne: "Girne",
  gazimagusa: "Gazimağusa",
  guzelyurt: "Güzelyurt",
  iskele: "İskele",
  lefke: "Lefke",
};
const nf2 = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });

export function loadServices(deps: SocialDeps): ServicesData | null {
  const q = deps.db.sqlite.prepare(
    "SELECT data, fetched_at FROM service_snapshots WHERE kind = ? AND key = ?",
  );
  const get = (kind: string, key: string) => {
    const r = q.get(kind, key) as { data: string; fetched_at: string } | undefined;
    if (!r) return null;
    try {
      return { data: JSON.parse(r.data) as Record<string, unknown>, at: r.fetched_at };
    } catch {
      return null;
    }
  };
  let latest = 0;
  const seen = (at: string) => {
    latest = Math.max(latest, Date.parse(at) || 0);
  };
  const weather: ServicesData["weather"] = [];
  for (const id of ["lefkosa", "girne", "gazimagusa", "guzelyurt"]) {
    const w = get("weather", id);
    const cur = w?.data.current as { tempC?: number; condition?: string } | undefined;
    if (w && cur && typeof cur.tempC === "number") {
      seen(w.at);
      weather.push({
        city: CITY[id] ?? id,
        t: Math.round(cur.tempC),
        icon: ICON_BY_COND[cur.condition ?? ""] ?? "Cloud",
      });
    }
  }
  const fx: ServicesData["fx"] = [];
  const fxs = get("fx", "all");
  if (fxs) {
    seen(fxs.at);
    for (const r of (fxs.data.rates as { code: string; mid: number; changePct: number | null }[]) ?? []) {
      if (["USD", "EUR", "GBP"].includes(r.code))
        fx.push({ k: r.code, v: nf2.format(r.mid), d: r.changePct ?? 0 });
    }
  }
  const gold = get("gold", "all");
  if (gold) {
    seen(gold.at);
    const g = (
      gold.data.items as { kind: string; buy: number | null; sell: number | null; changePct: number | null }[]
    )?.find((i) => i.kind === "gram");
    const v = g?.sell ?? g?.buy;
    if (g && typeof v === "number") fx.push({ k: "Gram altın", v: nf0.format(v), d: g.changePct ?? 0 });
  }
  const pharmacies: ServicesData["pharmacies"] = [];
  for (const id of ["lefkosa", "girne", "gazimagusa"]) {
    const p = get("pharmacies", id);
    const item = (p?.data.items as { name: string; phone: string | null }[] | undefined)?.[0];
    if (p && item) {
      seen(p.at);
      pharmacies.push({ d: CITY[id] ?? id, n: item.name, p: item.phone ?? "" });
    }
  }
  if (weather.length === 0 && fx.length === 0 && pharmacies.length === 0) return null;
  const l = shortLinkFor(deps, { kind: "services", id: "gunluk", path: "/rehber" }, "card");
  return {
    date: kktcLongDate(deps.clock.now()),
    updated: kktcHm(latest || deps.clock.now()),
    sourceNote: "Kaynak: Rehber verileri",
    link: displayLink(l.code).replace(/\/l\/.*$/, "/rehber"),
    weather,
    fx,
    pharmacies,
  };
}

// ------------------------------------------------------------------ digest data
export interface DigestData {
  title: string;
  edition: string;
  date: string;
  link: string;
  items: { shortId: string; loaded: LoadedStory }[];
}
export function loadDigest(
  deps: SocialDeps,
  edition: "morning" | "evening",
  date?: string,
): DigestData | null {
  const row = (
    date
      ? deps.db.sqlite
          .prepare(
            "SELECT date, items, title FROM digests WHERE date = ? AND edition = ? AND state != 'withdrawn' ORDER BY updated_at DESC LIMIT 1",
          )
          .get(date, edition)
      : deps.db.sqlite
          .prepare(
            "SELECT date, items, title FROM digests WHERE edition = ? AND state != 'withdrawn' ORDER BY date DESC, updated_at DESC LIMIT 1",
          )
          .get(edition)
  ) as { date: string; items: string; title: string } | undefined;
  if (!row) return null;
  const items = (JSON.parse(row.items) as { storyShortId: string; headline: string; line: string }[])
    .slice(0, 5)
    .map((it) => {
      const loaded = loadStory(deps, it.storyShortId, "social");
      if (!loaded || !autopostCheck(deps, loaded).ok) return null;
      if (it.line) loaded.data.summary = it.line;
      return { shortId: it.storyShortId, loaded };
    })
    .filter((x): x is { shortId: string; loaded: LoadedStory } => !!x);
  if (items.length === 0) return null;
  return {
    title: edition === "morning" ? "Günün Özeti" : "Akşam Özeti",
    edition: edition === "morning" ? "Sabah bülteni" : "Akşam bülteni",
    date: kktcLongDate(Date.parse(`${row.date}T09:00:00Z`)),
    link: brand.domain,
    items,
  };
}
