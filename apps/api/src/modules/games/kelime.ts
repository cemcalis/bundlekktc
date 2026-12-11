import { gameNumber, normalizeKelime, scoreKelime } from "@ada/shared";
import answersRaw from "../../../data/games/answers.json";
import validRaw from "../../../data/games/valid.json";
import { rngFrom, shuffled } from "./rng";

export interface WordLists {
  /** Curated common words, one per day. */
  answers: readonly string[];
  /** Everything accepted as a guess (answers are always included). */
  valid: ReadonlySet<string>;
}

export function loadWordLists(): WordLists {
  const answers = (answersRaw as string[]).map(normalizeKelime).filter((w) => w.length === 5);
  const valid = new Set((validRaw as string[]).map(normalizeKelime).filter((w) => w.length === 5));
  for (const w of answers) valid.add(w);
  return { answers: [...new Set(answers)], valid };
}

/**
 * Answer of a KKTC date. Every pass over the curated list uses a fresh (seeded) permutation, so no word repeats
 * inside a cycle and neighbouring days are unrelated. `salt` (ADA_GAMES_SEED) lets the owner re-roll all answers.
 */
export function kelimeAnswerFor(date: string, lists: WordLists, salt = ""): string {
  const n = gameNumber(date) - 1;
  const len = lists.answers.length;
  const cycle = Math.floor(n / len);
  const perm = shuffled(
    lists.answers.map((_, i) => i),
    rngFrom(`ada-kelime|${salt}|${cycle}`),
  );
  return lists.answers[perm[((n % len) + len) % len] as number] as string;
}

export function checkGuess(
  answer: string,
  raw: string,
  lists: WordLists,
):
  | { ok: true; guess: string; pattern: ReturnType<typeof scoreKelime>; solved: boolean }
  | { ok: false; reason: "bad_length" | "not_in_list" } {
  const guess = normalizeKelime(raw);
  if (guess.length !== 5) return { ok: false, reason: "bad_length" };
  if (!lists.valid.has(guess)) return { ok: false, reason: "not_in_list" };
  return { ok: true, guess, pattern: scoreKelime(answer, guess), solved: guess === answer };
}
