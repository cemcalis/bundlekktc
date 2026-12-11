import {
  BilmeceAnswerBodySchema,
  BilmeceAnswerResultSchema,
  BilmeceMetaSchema,
  EsleCheckBodySchema,
  EsleCheckResultSchema,
  EsleMetaSchema,
  EsleRevealSchema,
  GAMES_EPOCH,
  GamesDateQuerySchema,
  GamesTodaySchema,
  gameNumber,
  KELIME_MAX_GUESSES,
  KelimeGuessBodySchema,
  KelimeGuessResultSchema,
  KelimeMetaSchema,
  KelimeRevealBodySchema,
  KelimeRevealSchema,
  kktcDateKey,
  kktcLocalToUtcIso,
  normalizeKelime,
  shiftDate,
} from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { errors } from "../../lib/errors";
import { type Clock, systemClock } from "../../lib/time";
import { SqliteSnapshotStore } from "../services/store";
import { buildBilmece, type StoredBilmece } from "./bilmece";
import { esleBoardFor, esleCheck, esleReveal } from "./esle";
import { checkGuess, kelimeAnswerFor, loadWordLists, type WordLists } from "./kelime";

export interface GamesPluginOptions {
  /** Test hooks. */
  clock?: Clock;
  lists?: WordLists;
  salt?: string;
}

const LangQuery = z.object({ lang: z.enum(["tr", "en"]).default("tr") });
const DateLangQuery = GamesDateQuerySchema.extend(LangQuery.shape);
const noStore = { "cache-control": "no-store" } as const;
const SNAP_KIND = "games.bilmece";

/** Midnight (KKTC) that ends `date`. */
const nextMidnightIso = (date: string) => {
  const [y, m, d] = shiftDate(date, 1).split("-").map(Number) as [number, number, number];
  return kktcLocalToUtcIso(y, m, d);
};

const plugin: FastifyPluginAsyncZod<GamesPluginOptions> = async (app, opts) => {
  const clock = opts.clock ?? systemClock;
  const lists = opts.lists ?? loadWordLists();
  const salt = opts.salt ?? process.env.ADA_GAMES_SEED ?? "";
  const store = new SqliteSnapshotStore(app.ada.sqlite);
  const tag = ["games"];

  /** Today in KKTC, or an explicitly requested past day (never the future: answers must not leak early). */
  const resolveDate = (q?: string): string => {
    const today = kktcDateKey(clock.now());
    if (!q) return today;
    if (q > today || q < GAMES_EPOCH) throw errors.notFound("No such puzzle");
    return q;
  };

  const bilmeceFor = async (date: string): Promise<StoredBilmece | null> => {
    const snap = await store.get<StoredBilmece | { none: true }>(SNAP_KIND, date);
    if (snap && "questions" in snap.data) return snap.data;
    if (
      snap &&
      "none" in snap.data &&
      date === kktcDateKey(clock.now()) &&
      Date.parse(snap.fetchedAt) > clock.now() - 10 * 60_000
    )
      return null; // negative cache for 10 min on today only (news may arrive later)
    const built = buildBilmece(app.ada.sqlite, date, { electionMode: app.config.ADA_ELECTION_MODE, salt });
    const iso = new Date(clock.now()).toISOString();
    await store.put({
      kind: SNAP_KIND,
      key: date,
      data: built ?? { none: true },
      source: "games",
      fetchedAt: iso,
      validUntil: built ? "9999-12-31T00:00:00.000Z" : iso,
      failures: 0,
      lastError: null,
      stale: false,
    });
    return built;
  };

  app.get(
    "/v1/games/today",
    {
      schema: { tags: tag, summary: "Today's three games (KKTC date)", response: { 200: GamesTodaySchema } },
    },
    async (_req, reply) => {
      const date = resolveDate();
      const bilmece = await bilmeceFor(date);
      void reply.header("cache-control", "public, max-age=60, s-maxage=60");
      const number = gameNumber(date);
      return {
        date,
        number,
        nextAt: nextMidnightIso(date),
        games: [
          { id: "kelime" as const, number, available: true, reason: null },
          { id: "esle" as const, number, available: true, reason: null },
          {
            id: "bilmece" as const,
            number,
            available: !!bilmece,
            reason: bilmece ? null : ("not_enough_news" as const),
          },
        ],
      };
    },
  );

  // ----- Kelime
  app.get(
    "/v1/games/kelime",
    {
      schema: {
        tags: tag,
        summary: "Kelime puzzle metadata (the answer is never sent)",
        querystring: GamesDateQuerySchema,
        response: { 200: KelimeMetaSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.query.date);
      void reply.header("cache-control", "public, max-age=60, s-maxage=60");
      return { date, number: gameNumber(date), length: 5 as const, maxGuesses: 6 as const };
    },
  );

  app.post(
    "/v1/games/kelime/guess",
    {
      schema: {
        tags: tag,
        summary: "Validate and score one guess",
        body: KelimeGuessBodySchema,
        response: { 200: KelimeGuessResultSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.body.date);
      const r = checkGuess(kelimeAnswerFor(date, lists, salt), req.body.guess, lists);
      if (!r.ok)
        throw errors.validation(r.reason === "bad_length" ? "Five letters required" : "Not in word list", {
          reason: r.reason,
        });
      void reply.headers(noStore);
      return { date, guess: r.guess, pattern: r.pattern, solved: r.solved };
    },
  );

  app.post(
    "/v1/games/kelime/reveal",
    {
      schema: {
        tags: tag,
        summary: "Answer after all guesses are used (or solved)",
        body: KelimeRevealBodySchema,
        response: { 200: KelimeRevealSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.body.date);
      const answer = kelimeAnswerFor(date, lists, salt);
      const guesses = req.body.guesses.map(normalizeKelime);
      const solved = guesses.includes(answer);
      const spent = guesses.length >= KELIME_MAX_GUESSES && guesses.every((g) => lists.valid.has(g));
      if (!solved && !spent) throw errors.forbidden("Puzzle is still open");
      void reply.headers(noStore);
      return { date, answer };
    },
  );

  // ----- Eşle
  app.get(
    "/v1/games/esle",
    {
      schema: {
        tags: tag,
        summary: "Eşle board: 12 cards, partners are not revealed",
        querystring: GamesDateQuerySchema,
        response: { 200: EsleMetaSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.query.date);
      const b = esleBoardFor(date, salt);
      void reply.header("cache-control", "public, max-age=60, s-maxage=60");
      return { date, number: b.number, pairs: 6 as const, maxMistakes: 5 as const, cards: b.cards };
    },
  );

  app.post(
    "/v1/games/esle/check",
    {
      schema: {
        tags: tag,
        summary: "Is this pair a match? The relation label is revealed on a match only",
        querystring: LangQuery,
        body: EsleCheckBodySchema,
        response: { 200: EsleCheckResultSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.body.date);
      const r = esleCheck(esleBoardFor(date, salt), req.body.a, req.body.b);
      void reply.headers(noStore);
      return { match: r.match, relation: r.relation ? r.relation[req.query.lang] : null };
    },
  );

  app.post(
    "/v1/games/esle/reveal",
    {
      schema: {
        tags: tag,
        summary: "All pairs, after the mistake budget is spent",
        querystring: LangQuery,
        body: z.object({ date: GamesDateQuerySchema.shape.date, mistakes: z.number().int().min(0).max(99) }),
        response: { 200: EsleRevealSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.body.date);
      if (req.body.mistakes < 5) throw errors.forbidden("Puzzle is still open");
      void reply.headers(noStore);
      return { date, pairs: esleReveal(esleBoardFor(date, salt), req.query.lang) };
    },
  );

  // ----- Haber Bilmecesi
  app.get(
    "/v1/games/bilmece",
    {
      schema: {
        tags: tag,
        summary: "Quiz built from the previous day's real headlines (answers are not sent)",
        querystring: DateLangQuery,
        response: { 200: BilmeceMetaSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.query.date);
      const p = await bilmeceFor(date);
      if (!p) throw errors.notFound("Not enough news for today's quiz");
      void reply.header("cache-control", "public, max-age=60, s-maxage=60");
      return {
        date,
        number: p.number,
        questions: p.questions.map((q, id) => ({
          id,
          kind: q.kind,
          headlines: q.headlines,
          choices: q.choices[req.query.lang],
        })),
      };
    },
  );

  app.post(
    "/v1/games/bilmece/answer",
    {
      schema: {
        tags: tag,
        summary: "Check one answer; reveals the right choice and the story to read",
        body: BilmeceAnswerBodySchema,
        response: { 200: BilmeceAnswerResultSchema },
      },
    },
    async (req, reply) => {
      const date = resolveDate(req.body.date);
      const p = await bilmeceFor(date);
      const q = p?.questions[req.body.question];
      if (!q) throw errors.notFound("No such question");
      void reply.headers(noStore);
      return { correct: req.body.choice === q.correct, correctChoice: q.correct, storyPath: q.storyPath };
    },
  );
};

export default plugin;
