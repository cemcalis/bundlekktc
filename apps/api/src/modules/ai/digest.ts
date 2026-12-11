import { createHash } from "node:crypto";
import { foldTr, storyPath } from "@ada/shared";
import { brand } from "@ada/shared/brand";
import type { digests } from "../../db/schema";
import { newId } from "../../db/util";
import { KKTC_TZ } from "../../lib/time";
import { defaultIsElectionMode } from "../content/election";
import { loadContestedTerms } from "../content/terms";
import { buildCorpus, copiedRun, groundingReport, neutralityViolations } from "./gates";
import { callProvider, ensureStoryAi, extractiveFor, isLlm, loadStoryItems, providerFor } from "./pipeline";
import { PROMPT_VERSION } from "./prompts";
import { nowOf, upsertOutput } from "./store";
import { hasAttribution, truncateWords, wordCount } from "./text";
import type { AiDeps, DigestGen } from "./types";

export type DigestRow = typeof digests.$inferSelect;
export type Edition = "morning" | "evening";

/** KKTC civil date (YYYY-MM-DD) for a timestamp. */
export const kktcDate = (ms: number): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: KKTC_TZ }).format(new Date(ms));
/** Morning before 15:00 KKTC, evening after. */
export const currentEdition = (ms: number): Edition =>
  Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: KKTC_TZ, hour: "2-digit", hour12: false }).format(
      new Date(ms),
    ),
  ) < 15
    ? "morning"
    : "evening";

const EDITION_LABEL: Record<Edition, string> = { morning: "Sabah özeti", evening: "Akşam özeti" };
const GREETING: Record<Edition, string> = { morning: "Günaydın", evening: "İyi akşamlar" };

/** Story window (UTC approximation of the KKTC edition windows; DST shifts by one hour at most). */
function windowOf(date: string, edition: Edition): [string, string] {
  const d = Date.parse(`${date}T00:00:00Z`);
  const h = (n: number) => new Date(d + n * 3_600_000).toISOString();
  return edition === "morning" ? [h(-10), h(5)] : [h(5), h(15)];
}

/** TTS-friendly text: no markup, spoken percentages and currency, no raw URLs. */
export function ttsClean(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gu, "")
    .replace(/[*_`“”"]/gu, "")
    .replace(/%\s?(\d[\d.,]*)/gu, "yüzde $1")
    .replace(/₺\s?(\d[\d.,]*)/gu, "$1 lira")
    .replace(/\s+/gu, " ")
    .trim();
}

interface Cand {
  id: string;
  short_id: string;
  slug: string;
  original_title: string;
  neutral_title: string | null;
}

export async function buildDigest(
  deps: AiDeps,
  date: string,
  edition: Edition,
  opts: { force?: boolean; max?: number } = {},
): Promise<DigestRow> {
  const sqlite = deps.db.sqlite;
  const existing = sqlite
    .prepare("SELECT * FROM digests WHERE date = ? AND edition = ?")
    .get(date, edition) as Record<string, unknown> | undefined;
  const mapRow = (): DigestRow => getDigest(deps, date, edition) as DigestRow;
  if (existing && (existing.state === "withdrawn" || (existing.state === "published" && !opts.force)))
    return mapRow();

  const [from, to] = windowOf(date, edition);
  const electionMode = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  const query = (lo: string, hi: string): Cand[] =>
    sqlite
      .prepare(
        `SELECT id, short_id, slug, original_title, neutral_title FROM stories
       WHERE state = 'visible' AND ai_blocked = 0 AND last_published_at >= ? AND last_published_at < ?
         AND (election_political = 0 OR ? = 0)
       ORDER BY (region = 'kktc') DESC, heat DESC, last_published_at DESC LIMIT 30`,
      )
      .all(lo, hi, electionMode ? 1 : 0) as Cand[];
  const max = opts.max ?? 6;
  const picked: { c: Cand; headline: string; summary: string; sourceNames: string[] }[] = [];
  const seen = new Set<string>();
  const pickFrom = async (cands: Cand[]): Promise<void> => {
    for (const c of cands) {
      if (picked.length >= max) break;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      const ai = await ensureStoryAi(deps, c.id, { onDemand: true });
      if (ai.state !== "ok" || !ai.summary) continue;
      const names = [...new Set(loadStoryItems(deps, c.id).map((i) => i.sourceName))];
      picked.push({ c, headline: ai.headline.text, summary: ai.summary, sourceNames: names });
    }
  };
  await pickFrom(query(from, to));
  // A quiet (or not yet ingested) edition today falls back to the latest stories instead of an empty bulletin.
  if (picked.length === 0 && date >= kktcDate(deps.clock.now())) {
    const d0 = Date.parse(`${date}T00:00:00Z`);
    await pickFrom(
      query(new Date(d0 - 48 * 3_600_000).toISOString(), new Date(d0 + 24 * 3_600_000).toISOString()),
    );
  }

  const now = nowOf(deps);
  if (picked.length === 0) {
    const id = existing ? String(existing.id) : newId(deps.clock.now());
    sqlite
      .prepare(
        `INSERT INTO digests (id, date, edition, state, title, script, items, whatsapp_text, created_at, updated_at)
         VALUES (?, ?, ?, 'draft', ?, '', '[]', '', ?, ?)
         ON CONFLICT(date, edition) DO UPDATE SET state = 'draft', items = '[]', script = '', updated_at = excluded.updated_at`,
      )
      .run(id, date, edition, EDITION_LABEL[edition], now, now);
    return mapRow();
  }

  // lines: LLM (gated per line) with the story's own gated summary as the fallback
  const lines = new Map<string, string>();
  for (const p of picked) lines.set(p.c.short_id, truncateWords(p.summary, 45));
  const provider = providerFor(deps);
  let usedModel = extractiveFor(deps).modelFor("smart");
  if (isLlm(provider)) {
    try {
      const res = await callProvider(deps, provider, {
        tier: "smart",
        payload: {
          task: "digest",
          date,
          edition,
          stories: picked.map((p) => ({
            shortId: p.c.short_id,
            headline: p.headline,
            summary: p.summary,
            sourceNames: p.sourceNames,
          })),
        },
      });
      usedModel = res.model;
      const terms = loadContestedTerms();
      for (const l of (res.data as DigestGen).lines) {
        const p = picked.find((x) => x.c.short_id === l.shortId);
        if (!p) continue;
        const items = loadStoryItems(deps, p.c.id);
        const corpus = buildCorpus([
          ...items,
          {
            title: p.headline,
            excerpt: p.summary,
            sourceName: p.sourceNames.join(" "),
            privateText: undefined,
          },
        ]);
        const inputs = items.flatMap((i) => [i.title, i.excerpt]);
        const okLine =
          wordCount(l.line) > 0 &&
          wordCount(l.line) <= 45 &&
          groundingReport([l.line], corpus).missing.length === 0 &&
          copiedRun(l.line, inputs).run < 8 &&
          neutralityViolations([l.line], terms).length === 0 &&
          (hasAttribution(l.line) || p.sourceNames.some((n) => foldTr(l.line).includes(foldTr(n))));
        if (okLine) lines.set(l.shortId, l.line.trim());
      }
    } catch (err) {
      deps.log.warn({ err }, "digest LLM unavailable; using story summaries");
    }
  }

  const items = picked.map((p) => ({
    storyShortId: p.c.short_id,
    headline: p.headline,
    line: lines.get(p.c.short_id) ?? "",
  }));
  const dateLong = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00Z`));
  const title = `${EDITION_LABEL[edition]} · ${dateLong}`;
  const script = ttsClean(
    [
      `${GREETING[edition]}. ${brand.name} ${EDITION_LABEL[edition].toLowerCase()}, ${dateLong}.`,
      ...items.map((it, i) => `${i + 1}. haber. ${it.headline.replace(/[.!?]+$/u, "")}. ${it.line}`),
      `Ayrıntılar için ${brand.name} uygulamasına bakın.`,
    ].join("\n"),
  );
  const base = deps.config.ADA_PUBLIC_URL.replace(/\/$/u, "");
  const whatsappText = [
    `*${title}*`,
    "",
    ...picked.flatMap((p, i) => [
      `${i + 1}. *${items[i]?.headline}*`,
      `${items[i]?.line}`,
      `${base}${storyPath(p.c.slug, p.c.short_id)}`,
      "",
    ]),
    `${brand.name} · ${base}`,
  ].join("\n");

  const outputId = upsertOutput(deps, {
    kind: "digest_script",
    subjectKind: "digest",
    subjectId: `${date}:${edition}`,
    inputHash: createInputHash(
      picked.map((p) => p.c.short_id),
      lines,
    ),
    model: usedModel,
    promptVersion: PROMPT_VERSION,
    status: "ok",
    outputText: script,
    inputArticleIds: picked.map((p) => p.c.id),
    groundingScore: 1,
  });
  const id = existing ? String(existing.id) : newId(deps.clock.now());
  sqlite
    .prepare(
      `INSERT INTO digests (id, date, edition, state, title, script, ai_output_id, items, whatsapp_text, published_at, created_at, updated_at)
       VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(date, edition) DO UPDATE SET state = 'published', title = excluded.title, script = excluded.script,
         ai_output_id = excluded.ai_output_id, items = excluded.items, whatsapp_text = excluded.whatsapp_text,
         published_at = excluded.published_at, updated_at = excluded.updated_at`,
    )
    .run(id, date, edition, title, script, outputId, JSON.stringify(items), whatsappText, now, now, now);
  return mapRow();
}

function createInputHash(ids: string[], lines: Map<string, string>): string {
  return createHash("sha256")
    .update(JSON.stringify([ids, [...lines.entries()]]))
    .digest("hex");
}

export function getDigest(deps: AiDeps, date: string, edition: Edition): DigestRow | null {
  const r = deps.db.sqlite
    .prepare("SELECT * FROM digests WHERE date = ? AND edition = ?")
    .get(date, edition) as
    | (Omit<
        DigestRow,
        "items" | "aiOutputId" | "whatsappText" | "publishedAt" | "createdAt" | "updatedAt"
      > & {
        items: string;
        ai_output_id: string | null;
        whatsapp_text: string;
        published_at: string | null;
        created_at: string;
        updated_at: string;
      })
    | undefined;
  if (!r) return null;
  return {
    id: r.id,
    date: r.date,
    edition: r.edition,
    state: r.state,
    title: r.title,
    script: r.script,
    aiOutputId: r.ai_output_id,
    items: JSON.parse(r.items) as DigestRow["items"],
    whatsappText: r.whatsapp_text,
    publishedAt: r.published_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}
