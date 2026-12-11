import { emptyStats, type GameId, type GameStats, GameStatsSchema } from "@ada/shared";
import { readJson as read, writeJson as write } from "@/lib/storage";

const P = "ada.games.v1.";
export const readState = <T>(key: string): Promise<T | null> => read<T | null>(P + key, null);
export const writeState = (key: string, value: unknown): Promise<void> => write(P + key, value);

export async function loadStats(game: GameId): Promise<GameStats> {
  const parsed = GameStatsSchema.safeParse(await readState(`${game}.stats`));
  return parsed.success ? parsed.data : emptyStats(6);
}
export const saveStats = (game: GameId, s: GameStats) => writeState(`${game}.stats`, s);
