import { z } from "zod";
import { brand } from "../brand";
import { KKTC_TIME_ZONE } from "../constants/time";
import { toLowerTr, toUpperTr } from "../text/fold";
import { IsoDateSchema, IsoDateTimeSchema } from "./common";

/**
 * Daily games: Kelime (5-letter Turkish word), Eşle (pairs) and Haber Bilmecesi (news quiz).
 * One puzzle per KKTC calendar day, identical on web, iOS and Android. Answers never ship with the puzzle:
 * clients ask the server to validate every move. Stats live on the device only (no accounts).
 */

export const GAME_IDS = ["kelime", "esle", "bilmece"] as const;
export const GameIdSchema = z.enum(GAME_IDS);
export type GameId = z.infer<typeof GameIdSchema>;

export const KELIME_LENGTH = 5;
export const KELIME_MAX_GUESSES = 6;
export const ESLE_PAIRS = 6;
export const ESLE_MAX_MISTAKES = 5;
export const BILMECE_QUESTIONS = 5;
/** Puzzle numbers count days from here (KKTC date): 2026-11-28 is number 332. */
export const GAMES_EPOCH = "2026-01-01";

// ---------------------------------------------------------------------------------------------------------------
// Schemas

export const GamesDateQuerySchema = z.object({ date: IsoDateSchema.optional() });

export const GameCardSchema = z.object({
  id: GameIdSchema,
  number: z.number().int().positive(),
  available: z.boolean(),
  /** Why a game is missing today (Haber Bilmecesi needs enough news). */
  reason: z.enum(["not_enough_news"]).nullable().default(null),
});
export const GamesTodaySchema = z.object({
  date: IsoDateSchema,
  number: z.number().int().positive(),
  /** Next puzzle unlocks at this instant (KKTC midnight). */
  nextAt: IsoDateTimeSchema,
  games: z.array(GameCardSchema),
});
export type GamesToday = z.infer<typeof GamesTodaySchema>;

// Kelime
export const KelimeMetaSchema = z.object({
  date: IsoDateSchema,
  number: z.number().int().positive(),
  length: z.literal(KELIME_LENGTH),
  maxGuesses: z.literal(KELIME_MAX_GUESSES),
});
export type KelimeMeta = z.infer<typeof KelimeMetaSchema>;

export const KelimeCellSchema = z.enum(["hit", "near", "miss"]);
export type KelimeCell = z.infer<typeof KelimeCellSchema>;

export const KelimeGuessBodySchema = z.object({
  date: IsoDateSchema.optional(),
  guess: z.string().min(1).max(32),
});
export const KelimeGuessResultSchema = z.object({
  date: IsoDateSchema,
  guess: z.string(),
  pattern: z.array(KelimeCellSchema).length(KELIME_LENGTH),
  solved: z.boolean(),
});
export type KelimeGuessResult = z.infer<typeof KelimeGuessResultSchema>;

/** Gives up / lost: the client sends the guesses it made; the answer is returned once they are all used up. */
export const KelimeRevealBodySchema = z.object({
  date: IsoDateSchema.optional(),
  guesses: z.array(z.string().max(32)).min(1).max(KELIME_MAX_GUESSES),
});
export const KelimeRevealSchema = z.object({ date: IsoDateSchema, answer: z.string() });

// Eşle
export const EsleCardSchema = z.object({
  id: z
    .number()
    .int()
    .min(0)
    .max(ESLE_PAIRS * 2 - 1),
  text: z.string(),
});
export const EsleMetaSchema = z.object({
  date: IsoDateSchema,
  number: z.number().int().positive(),
  pairs: z.literal(ESLE_PAIRS),
  maxMistakes: z.literal(ESLE_MAX_MISTAKES),
  cards: z.array(EsleCardSchema).length(ESLE_PAIRS * 2),
});
export type EsleMeta = z.infer<typeof EsleMetaSchema>;
export const EsleCheckBodySchema = z.object({
  date: IsoDateSchema.optional(),
  a: z
    .number()
    .int()
    .min(0)
    .max(ESLE_PAIRS * 2 - 1),
  b: z
    .number()
    .int()
    .min(0)
    .max(ESLE_PAIRS * 2 - 1),
});
export const EsleCheckResultSchema = z.object({
  match: z.boolean(),
  /** Short relation label, only revealed on a match ("Ülke ve başkenti"). */
  relation: z.string().nullable(),
});
export type EsleCheckResult = z.infer<typeof EsleCheckResultSchema>;
export const EsleRevealSchema = z.object({
  date: IsoDateSchema,
  pairs: z.array(z.object({ a: z.number().int(), b: z.number().int(), relation: z.string() })),
});

// Haber Bilmecesi
export const BilmeceQuestionKindSchema = z.enum(["category", "source", "order", "coverage", "compare"]);
/** category: one headline, pick its category; source: first publisher; coverage: one headline, how many sources;
 * order: two headlines, which came first; compare: two headlines, which one had more sources. */
export const BilmeceQuestionSchema = z.object({
  id: z
    .number()
    .int()
    .min(0)
    .max(BILMECE_QUESTIONS - 1),
  kind: BilmeceQuestionKindSchema,
  /** Verbatim headline(s) the question is about. */
  headlines: z.array(z.string()).min(1).max(2),
  choices: z.array(z.string()).min(2).max(4),
});
export const BilmeceMetaSchema = z.object({
  date: IsoDateSchema,
  number: z.number().int().positive(),
  questions: z.array(BilmeceQuestionSchema).length(BILMECE_QUESTIONS),
});
export type BilmeceMeta = z.infer<typeof BilmeceMetaSchema>;
export const BilmeceAnswerBodySchema = z.object({
  date: IsoDateSchema.optional(),
  question: z
    .number()
    .int()
    .min(0)
    .max(BILMECE_QUESTIONS - 1),
  choice: z.number().int().min(0).max(3),
});
export const BilmeceAnswerResultSchema = z.object({
  correct: z.boolean(),
  correctChoice: z.number().int(),
  /** Story to read about it (path inside the app/site), for the "habere git" link. */
  storyPath: z.string().nullable(),
});
export type BilmeceAnswerResult = z.infer<typeof BilmeceAnswerResultSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Pure helpers shared by API, web and mobile

/** Turkish letters of the Kelime alphabet (lowercase). */
export const TR_LETTERS = "abcçdefgğhıijklmnoöprsştuüvyz";
/** Turkish Q keyboard rows (letters only; Enter and Delete are added by the UI row 3). */
export const TR_KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ["e", "r", "t", "y", "u", "ı", "o", "p", "ğ", "ü"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ş", "i"],
  ["z", "c", "v", "b", "n", "m", "ö", "ç"],
];

/** Lowercase with Turkish rules (I -> ı, İ -> i), NFC, letters of the alphabet only. */
export function normalizeKelime(input: string): string {
  const s = toLowerTr(input.normalize("NFC"));
  let out = "";
  for (const ch of s) if (TR_LETTERS.includes(ch)) out += ch;
  return out;
}

/** Upper-case for display on tiles (i -> İ, ı -> I). */
export function displayKelime(word: string): string {
  return toUpperTr(word);
}

/** KKTC calendar date (YYYY-MM-DD) of an instant. Same result on every platform and server time zone. */
export function kktcDateKey(at: Date | number = Date.now()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: KKTC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(at));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}`;
}

const DAY_MS = 86_400_000;
const dateToDays = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY_MS);

/** Puzzle number of a KKTC date (epoch day = 1). */
export function gameNumber(date: string): number {
  return dateToDays(date) - dateToDays(GAMES_EPOCH) + 1;
}

/** Date shifted by whole days (calendar arithmetic, no time zone involved). */
export function shiftDate(date: string, days: number): string {
  return new Date((dateToDays(date) + days) * DAY_MS).toISOString().slice(0, 10);
}

/** Two-pass scoring: exact positions first, then letters present elsewhere (each answer letter used once). */
export function scoreKelime(answer: string, guess: string): KelimeCell[] {
  const a = [...answer];
  const g = [...guess];
  const out: KelimeCell[] = g.map(() => "miss");
  const left: Record<string, number> = {};
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) out[i] = "hit";
    else left[a[i] as string] = (left[a[i] as string] ?? 0) + 1;
  }
  for (let i = 0; i < g.length; i++) {
    const ch = g[i] as string;
    if (out[i] !== "hit" && (left[ch] ?? 0) > 0) {
      out[i] = "near";
      left[ch] = (left[ch] ?? 0) - 1;
    }
  }
  return out;
}

const RANK: Record<KelimeCell, number> = { miss: 0, near: 1, hit: 2 };
/** Best known state per keyboard letter from all scored guesses. */
export function keyboardStates(
  rows: { guess: string; pattern: readonly KelimeCell[] }[],
): Record<string, KelimeCell> {
  const out: Record<string, KelimeCell> = {};
  for (const r of rows)
    [...r.guess].forEach((ch, i) => {
      const p = r.pattern[i] as KelimeCell;
      const cur = out[ch];
      if (cur === undefined || RANK[p] > RANK[cur]) out[ch] = p;
    });
  return out;
}

// Stats (device-local)

export const GameStatsSchema = z.object({
  played: z.number().int().default(0),
  won: z.number().int().default(0),
  streak: z.number().int().default(0),
  maxStreak: z.number().int().default(0),
  lastPlayedDate: IsoDateSchema.nullable().default(null),
  /** Kelime: index n = solved with n+1 guesses. Eşle/Bilmece: index = score bucket (see UI). */
  dist: z.array(z.number().int()).default([]),
});
export type GameStats = z.infer<typeof GameStatsSchema>;
export const emptyStats = (buckets: number): GameStats => ({
  played: 0,
  won: 0,
  streak: 0,
  maxStreak: 0,
  lastPlayedDate: null,
  dist: Array.from({ length: buckets }, () => 0),
});

/**
 * Record a finished puzzle. `bucket` is the distribution slot (null for no slot, e.g. a loss). Idempotent per date:
 * recording the same date twice changes nothing. The streak survives only if the previous play was yesterday.
 */
export function recordResult(prev: GameStats, date: string, won: boolean, bucket: number | null): GameStats {
  if (prev.lastPlayedDate === date) return prev;
  const consecutive = prev.lastPlayedDate !== null && shiftDate(prev.lastPlayedDate, 1) === date;
  const streak = won ? (consecutive || prev.streak === 0 ? prev.streak + 1 : 1) : 0;
  const dist = [...prev.dist];
  if (won && bucket !== null && bucket >= 0 && bucket < dist.length) dist[bucket] = (dist[bucket] ?? 0) + 1;
  return {
    played: prev.played + 1,
    won: prev.won + (won ? 1 : 0),
    streak,
    maxStreak: Math.max(prev.maxStreak, streak),
    lastPlayedDate: date,
    dist,
  };
}

/** A streak is only alive while the last win was today or yesterday; used for display. */
export function liveStreak(stats: GameStats, today: string): number {
  if (!stats.lastPlayedDate || stats.streak === 0) return 0;
  return stats.lastPlayedDate === today || shiftDate(stats.lastPlayedDate, 1) === today ? stats.streak : 0;
}

// Spoiler-free share text (WhatsApp / Instagram friendly: plain text, circles, link)

const CELL_GLYPH: Record<KelimeCell, string> = { hit: "\u{1F7E2}", near: "\u{1F7E1}", miss: "⚫" };

export function gamesUrl(game: GameId, base = `https://${brand.domain}`): string {
  return `${base}/oyunlar/${game}`;
}

export function shareKelime(opts: {
  number: number;
  rows: readonly (readonly KelimeCell[])[];
  solved: boolean;
  lang?: "tr" | "en";
}): string {
  const score = opts.solved ? `${opts.rows.length}/${KELIME_MAX_GUESSES}` : `X/${KELIME_MAX_GUESSES}`;
  const grid = opts.rows.map((r) => r.map((c) => CELL_GLYPH[c]).join("")).join("\n");
  return `${brand.name} Kelime #${opts.number} ${score}\n${grid}\n${gamesUrl("kelime")}`;
}

export function shareEsle(opts: {
  number: number;
  mistakes: number;
  solved: boolean;
  maxMistakes?: number;
}): string {
  const max = opts.maxMistakes ?? ESLE_MAX_MISTAKES;
  const dots = `${"\u{1F7E2}".repeat(opts.solved ? ESLE_PAIRS : 0)}${"\u{1F7E0}".repeat(opts.mistakes)}`;
  const head = opts.solved ? `${opts.mistakes}/${max} hata` : "X";
  return `${brand.name} Eşle #${opts.number} ${head}\n${dots || "⚫"}\n${gamesUrl("esle")}`;
}

export function shareBilmece(opts: { number: number; results: readonly boolean[] }): string {
  const score = opts.results.filter(Boolean).length;
  const row = opts.results.map((r) => (r ? "\u{1F7E2}" : "⚫")).join("");
  return `${brand.name} Haber Bilmecesi #${opts.number} ${score}/${opts.results.length}\n${row}\n${gamesUrl("bilmece")}`;
}
