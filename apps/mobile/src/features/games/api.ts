import {
  type BilmeceAnswerResult,
  BilmeceAnswerResultSchema,
  type BilmeceMeta,
  BilmeceMetaSchema,
  type EsleCheckResult,
  EsleCheckResultSchema,
  type EsleMeta,
  EsleMetaSchema,
  EsleRevealSchema,
  type GamesToday,
  GamesTodaySchema,
  type KelimeGuessResult,
  KelimeGuessResultSchema,
  type KelimeMeta,
  KelimeMetaSchema,
  KelimeRevealSchema,
} from "@ada/shared";
import { API_URL } from "@/lib/env";
import type { GamesLang } from "./i18n";

export class GameApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** "not_in_list" | "bad_length" for Kelime guesses. */
    readonly reason: string | null,
  ) {
    super(code);
  }
}

async function call<T>(
  schema: { parse: (input: unknown) => T },
  path: string,
  init?: { body?: unknown; query?: Record<string, string | undefined> },
): Promise<T> {
  const qs = Object.entries(init?.query ?? {})
    .filter(([, v]) => !!v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`)
    .join("&");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12_000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/games${path}${qs ? `?${qs}` : ""}`, {
      method: init?.body === undefined ? "GET" : "POST",
      headers:
        init?.body === undefined
          ? { accept: "application/json" }
          : { accept: "application/json", "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      signal: ctl.signal,
    });
  } catch {
    throw new GameApiError(0, "network_error", null);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let code = "error";
    let reason: string | null = null;
    try {
      const j = (await res.json()) as { error?: { code?: string; details?: { reason?: string } } };
      code = j.error?.code ?? code;
      reason = j.error?.details?.reason ?? null;
    } catch {
      /* non-JSON error body */
    }
    throw new GameApiError(res.status, code, reason);
  }
  return schema.parse(await res.json());
}

export const gamesApi = {
  today: (): Promise<GamesToday> => call(GamesTodaySchema, "/today"),
  kelime: (): Promise<KelimeMeta> => call(KelimeMetaSchema, "/kelime"),
  kelimeGuess: (guess: string, date: string): Promise<KelimeGuessResult> =>
    call(KelimeGuessResultSchema, "/kelime/guess", { body: { guess, date } }),
  kelimeReveal: (guesses: string[], date: string) =>
    call(KelimeRevealSchema, "/kelime/reveal", { body: { guesses, date } }),
  esle: (): Promise<EsleMeta> => call(EsleMetaSchema, "/esle"),
  esleCheck: (a: number, b: number, date: string, lang: GamesLang): Promise<EsleCheckResult> =>
    call(EsleCheckResultSchema, "/esle/check", { body: { a, b, date }, query: { lang } }),
  esleReveal: (mistakes: number, date: string, lang: GamesLang) =>
    call(EsleRevealSchema, "/esle/reveal", { body: { mistakes, date }, query: { lang } }),
  bilmece: (lang: GamesLang): Promise<BilmeceMeta> =>
    call(BilmeceMetaSchema, "/bilmece", { query: { lang } }),
  bilmeceAnswer: (question: number, choice: number, date: string): Promise<BilmeceAnswerResult> =>
    call(BilmeceAnswerResultSchema, "/bilmece/answer", { body: { question, choice, date } }),
};
