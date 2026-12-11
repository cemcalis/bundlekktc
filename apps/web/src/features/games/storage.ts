/** Device-local persistence. Every access is guarded: private mode, blocked storage and SSR must not break a game. */
import { emptyStats, type GameId, type GameStats, GameStatsSchema } from "@/lib/shared-full";

const P = "ada.games.v1.";

export function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(P + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(P + key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the game keeps working in memory */
  }
}

const BUCKETS: Record<GameId, number> = { kelime: 6, esle: 6, bilmece: 6 };

export function loadStats(game: GameId): GameStats {
  const parsed = GameStatsSchema.safeParse(readJson(`${game}.stats`));
  return parsed.success ? parsed.data : emptyStats(BUCKETS[game]);
}
export const saveStats = (game: GameId, s: GameStats) => writeJson(`${game}.stats`, s);
