import type { z } from "zod";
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
} from "@/lib/shared-full";
import type { GamesLang } from "./i18n";

export class GameApiError extends Error {
  constructor(
    readonly status: number,
    /** API error code or "network_error". */
    readonly code: string,
    /** e.g. "not_in_list" | "bad_length" for Kelime guesses. */
    readonly reason: string | null,
  ) {
    super(code);
  }
}

async function call<S extends z.ZodType>(
  schema: S,
  path: string,
  init?: { body?: unknown; query?: Record<string, string | undefined> },
): Promise<z.output<S>> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(init?.query ?? {})) if (v) qs.set(k, v);
  const url = `/api/v1/games${path}${qs.size ? `?${qs}` : ""}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.body === undefined ? "GET" : "POST",
      headers: {
        accept: "application/json",
        ...(init?.body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new GameApiError(0, "network_error", null);
  }
  if (!res.ok) {
    let code = "error";
    let reason: string | null = null;
    try {
      const j = (await res.json()) as { error?: { code?: string; details?: { reason?: string } } };
      code = j.error?.code ?? code;
      reason = j.error?.details?.reason ?? null;
    } catch {
      /* non-JSON body */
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
