import { createHash } from "node:crypto";
import { createTranslator, DISTRICTS } from "@ada/shared";
import { brand } from "@ada/shared/brand";
import { KKTC_TZ } from "../../lib/time";
import { currentEdition, type Edition, kktcDate } from "../ai/digest";
import { ensureStoryAi, loadStoryItems } from "../ai/pipeline";
import type { AiDeps } from "../ai/types";
import { defaultIsElectionMode } from "../content/election";
import type { StoryRow } from "../feed/mapper";
import { districtFamily } from "../feed/queries";
import { StorySeen } from "../feed/seen";
import { type Briefing, BriefingSchema } from "./schema";
import { buildScript, leadSentences, sameHeadline, twoSentenceSummary } from "./script";

export const MIN_ITEMS = 5;
export const MAX_ITEMS = 8;
const WINDOW_MS = 36 * 3_600_000;
const SCAN = 60;
const PER_CATEGORY = 3;
/** Rebuild at most this often inside an edition (the ETag only changes if the ranking did). */
export const CACHE_TTL_MS = 10 * 60_000;

export interface BriefingParams {
  locale?: string;
  district?: string | null;
  topic?: string | null;
  edition?: Edition;
}

interface Cand {
  id: string;
  short_id: string;
  slug: string;
  category: string;
  source_count: number;
  last_published_at: string;
  original_title: string;
  lead_article_id: string | null;
  neutral_title: string | null;
}

const TITLES = { tr: "Günün Özeti", en: "Daily briefing" } as const;
const GREETING: Record<Edition, string> = { morning: "Günaydın", evening: "İyi akşamlar" };
const LONG_DATE = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
  year: "numeric",
  weekday: "long",
});

/** Instant (ms) the edition window opens: 00:00 KKTC for the morning, 15:00 for the evening. */
export function editionStart(date: string, edition: Edition): string {
  const hour = edition === "morning" ? 0 : 15;
  const guess = Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00Z`);
  // Correct for the KKTC UTC offset on that date (+2 / +3).
  const h = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: KKTC_TZ, hour: "2-digit", hour12: false }).format(
      new Date(guess),
    ),
  );
  const offset = (h - hour + 24) % 24;
  return new Date(guess - offset * 3_600_000).toISOString();
}

const districtName = (id: string): string | undefined => DISTRICTS.find((d) => d.id === id)?.tr;

function candidates(deps: AiDeps, p: BriefingParams): Cand[] {
  const where = [
    "s.state = 'visible'",
    "s.ai_blocked = 0",
    "s.sensitive_class IS NULL",
    "s.last_published_at >= ?",
    "s.last_published_at <= ?",
  ];
  const now = deps.clock.now();
  const params: unknown[] = [
    new Date(now - WINDOW_MS).toISOString(),
    new Date(now + 3_600_000).toISOString(),
  ];
  const electionMode = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  if (electionMode) where.push("s.election_political = 0");
  if (p.district) {
    const fam = districtFamily(p.district);
    where.push(
      `EXISTS (SELECT 1 FROM json_each(s.districts) j WHERE j.value IN (${fam.map(() => "?").join(",")}))`,
    );
    params.push(...fam);
  }
  if (p.topic) {
    where.push(
      "EXISTS (SELECT 1 FROM story_topics st JOIN topics t ON t.id = st.topic_id WHERE st.story_id = s.id AND t.slug = ?)",
    );
    params.push(p.topic);
  }
  const rows = deps.db.sqlite
    .prepare(
      `SELECT s.id, s.short_id, s.slug, s.category, s.source_count, s.last_published_at, s.original_title, s.lead_article_id, s.neutral_title
       FROM stories s WHERE ${where.join(" AND ")}
       ORDER BY s.is_breaking DESC, (s.region = 'kktc') DESC, s.heat DESC, s.source_count DESC, s.last_published_at DESC
       LIMIT ${SCAN}`,
    )
    .all(...params) as Cand[];
  // dedupe net: a story that is the same story as a higher ranked one is never read out twice
  const seen = new StorySeen({ sqlite: deps.db.sqlite });
  return rows.filter((r) => seen.accept(r as unknown as StoryRow));
}

/** Ranked top stories with a 2-sentence summary each. Stories without usable text are skipped. */
async function pickItems(deps: AiDeps, p: BriefingParams): Promise<Briefing["items"]> {
  const out: Briefing["items"] = [];
  const perCategory = new Map<string, number>();
  const heads: string[] = [];
  for (const c of candidates(deps, p)) {
    if (out.length >= MAX_ITEMS) break;
    if ((perCategory.get(c.category) ?? 0) >= PER_CATEGORY) continue;
    const ai = await ensureStoryAi(deps, c.id, { onDemand: true });
    const items = loadStoryItems(deps, c.id);
    let summary = "";
    let kind: "ai" | "excerpt" = "ai";
    if (ai.state === "ok" && ai.summary) summary = twoSentenceSummary(ai.summary);
    if (!summary) {
      // Extractive fallback: only the policy-clamped excerpt of a source that allows excerpts.
      const lead = items.find((i) => i.excerptAllowed && i.excerpt.trim().length >= 40);
      if (lead) {
        summary = leadSentences(lead.excerpt, 2, 240).join(" ");
        kind = "excerpt";
      }
    }
    const headline = (ai.headline.text || c.original_title).trim();
    if (!summary || !headline || heads.some((h) => sameHeadline(h, headline))) continue;
    heads.push(headline);
    perCategory.set(c.category, (perCategory.get(c.category) ?? 0) + 1);
    const names = [...new Set(items.map((i) => i.sourceName))];
    out.push({
      rank: out.length + 1,
      shortId: c.short_id,
      headline,
      summary,
      summaryKind: kind,
      sources: names.slice(0, 4).map((name) => ({ name })),
      sourceCount: Math.max(1, c.source_count, names.length),
      publishedAt: c.last_published_at,
      category: c.category,
      path: `/haber/${c.slug}-${c.short_id}`,
      appLink: `ada://haber/${c.slug}-${c.short_id}`,
    });
  }
  return out;
}

/** The briefing link used by push and widgets (see docs/BRIEFING.md). */
export const BRIEFING_PATH = "/gunun-ozeti";
export const BRIEFING_APP_LINK = "ada://gunun-ozeti";

export async function buildBriefing(deps: AiDeps, p: BriefingParams): Promise<Briefing | null> {
  const now = deps.clock.now();
  const date = kktcDate(now);
  const edition = p.edition ?? currentEdition(now);
  const items = await pickItems(deps, p);
  if (items.length === 0) return null;

  const t = createTranslator(p.locale ?? "tr");
  const dateLong = LONG_DATE.format(new Date(`${date}T12:00:00Z`));
  const scope = p.district ? districtName(p.district) : undefined;
  const intro = `${brand.name} günün özeti${scope ? `, ${scope} için` : ""}, ${dateLong}. Sizin için ${items.length} haber.`;
  const script = buildScript({
    greeting: GREETING[edition],
    intro,
    items: items.map((i) => ({
      headline: i.headline,
      summary: i.summary,
      sourceNames: i.sources.map((s) => s.name),
    })),
    outro: `Özet bu kadar. Ayrıntılar için ${brand.name} uygulamasına bakın.`,
  });
  const lang = p.locale === "en" ? "en" : "tr";
  const idParts = [date, edition, p.district ?? "", p.topic ?? ""];
  const q = new URLSearchParams();
  if (p.district) q.set("district", p.district);
  if (p.topic) q.set("topic", p.topic);
  const qs = q.size > 0 ? `?${q.toString()}` : "";
  const body: Briefing = {
    id: idParts.join(":"),
    date,
    edition,
    title: TITLES[lang],
    locale: lang,
    district: p.district ?? null,
    topic: p.topic ?? null,
    generatedAt: editionStart(date, edition),
    aiLabel: t("ai.summaryLabel"),
    estimatedSeconds: Math.round(script.totalMs / 1000),
    items,
    script,
    path: `${BRIEFING_PATH}${qs}`,
    appLink: `${BRIEFING_APP_LINK}${qs}`,
  };
  return BriefingSchema.parse(body);
}

// ------------------------------------------------------------------ cache (per edition)
interface Entry {
  at: number;
  body: Briefing | null;
}
const cache = new Map<string, Entry>();
const building = new Map<string, Promise<Briefing | null>>();
const MAX_ENTRIES = 96;

export const cacheKey = (deps: AiDeps, p: BriefingParams): string => {
  const now = deps.clock.now();
  return [
    kktcDate(now),
    p.edition ?? currentEdition(now),
    p.locale === "en" ? "en" : "tr",
    p.district ?? "",
    p.topic ?? "",
  ].join("|");
};

export function clearBriefingCache(): void {
  cache.clear();
  building.clear();
}

/** Cached per edition + locale + scope; concurrent requests share one build. */
export async function getBriefing(deps: AiDeps, p: BriefingParams): Promise<Briefing | null> {
  const key = cacheKey(deps, p);
  const hit = cache.get(key);
  const now = deps.clock.now();
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.body;
  let run = building.get(key);
  if (!run) {
    run = buildBriefing(deps, p)
      .then((body) => {
        if (cache.size >= MAX_ENTRIES) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) cache.delete(oldest);
        }
        cache.delete(key);
        cache.set(key, { at: now, body });
        return body;
      })
      .finally(() => building.delete(key));
    building.set(key, run);
  }
  return run;
}

/** Content fingerprint for logs/tests (the HTTP ETag is derived from the serialized body). */
export const fingerprint = (b: Briefing): string =>
  createHash("sha1")
    .update(JSON.stringify(b.items.map((i) => [i.shortId, i.summary])))
    .digest("hex")
    .slice(0, 12);
