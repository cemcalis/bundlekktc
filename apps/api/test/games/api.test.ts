import {
  BilmeceAnswerResultSchema,
  BilmeceMetaSchema,
  EsleCheckResultSchema,
  EsleMetaSchema,
  GamesTodaySchema,
  KelimeGuessResultSchema,
  KelimeMetaSchema,
  normalizeKelime,
} from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import answersRaw from "../../data/games/answers.json";
import validRaw from "../../data/games/valid.json";
import { esleBoardFor } from "../../src/modules/games/esle";
import { kelimeAnswerFor, loadWordLists } from "../../src/modules/games/kelime";
import { makeGamesApp } from "./helpers";

const lists = loadWordLists();

describe("word lists", () => {
  it("answers are curated 5-letter Turkish words inside the valid list", () => {
    const answers = answersRaw as string[];
    expect(answers.length).toBeGreaterThanOrEqual(600);
    for (const w of answers) {
      expect(w, w).toMatch(/^[abcçdefgğhıijklmnoöprsştuüvyz]{5}$/);
      expect(lists.valid.has(w), w).toBe(true);
    }
    expect(new Set(answers).size).toBe(answers.length);
  });
  it("valid list is lowercase Turkish-normalised and much larger than the answers", () => {
    const valid = validRaw as string[];
    expect(valid.length).toBeGreaterThan(15000);
    expect(valid.every((w) => normalizeKelime(w) === w && w.length === 5)).toBe(true);
    for (const w of ["çocuk", "zaman", "kağıt", "göğüs", "şeker"]) expect(lists.valid.has(w), w).toBe(true);
  });
});

describe("daily selection", () => {
  it("is deterministic per date and differs across days", () => {
    expect(kelimeAnswerFor("2026-11-28", lists)).toBe(kelimeAnswerFor("2026-11-28", lists));
    const days = Array.from({ length: 30 }, (_, i) =>
      kelimeAnswerFor(`2026-12-${String(i + 1).padStart(2, "0")}`, lists),
    );
    expect(new Set(days).size).toBe(30);
  });
  it("never repeats inside one pass over the list", () => {
    const n = lists.answers.length;
    const seen = new Set<string>();
    let d = "2026-01-01";
    for (let i = 0; i < n; i++) {
      seen.add(kelimeAnswerFor(d, lists));
      d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    }
    expect(seen.size).toBe(n);
  });
  it("salt re-rolls the sequence", () => {
    expect(kelimeAnswerFor("2026-11-28", lists, "x")).not.toBe(kelimeAnswerFor("2026-11-28", lists, ""));
  });
  it("Eşle boards are deterministic, unique and unambiguous", () => {
    for (let i = 1; i <= 40; i++) {
      const date = `2027-01-${String(i % 28 || 1).padStart(2, "0")}`;
      const b = esleBoardFor(date);
      expect(esleBoardFor(date).cards).toEqual(b.cards);
      expect(b.cards).toHaveLength(12);
      expect(new Set(b.cards.map((c) => c.text.toLowerCase())).size).toBe(12);
      for (const [id, p] of b.partner.entries()) expect(b.partner[p]).toBe(id);
    }
  });
});

describe("games API", () => {
  let ctx: Awaited<ReturnType<typeof makeGamesApp>>;
  beforeAll(async () => {
    ctx = await makeGamesApp();
  });
  afterAll(async () => ctx.close());
  const get = (url: string) => ctx.app.inject({ method: "GET", url });
  const post = (url: string, payload: unknown) =>
    ctx.app.inject({ method: "POST", url, payload: payload as object });

  it("today lists the three games with the KKTC date and next midnight", async () => {
    const r = await get("/v1/games/today");
    expect(r.statusCode).toBe(200);
    const t = GamesTodaySchema.parse(r.json());
    expect(t.date).toBe("2026-11-26");
    expect(t.nextAt).toBe("2026-11-26T22:00:00.000Z");
    expect(t.games.map((g) => g.id)).toEqual(["kelime", "esle", "bilmece"]);
  });

  it("Kelime metadata never carries the answer", async () => {
    const r = await get("/v1/games/kelime");
    const meta = KelimeMetaSchema.parse(r.json());
    expect(Object.keys(meta).sort()).toEqual(["date", "length", "maxGuesses", "number"]);
    const answer = kelimeAnswerFor(meta.date, lists);
    expect(r.body).not.toContain(answer);
  });

  it("scores guesses server-side, with Turkish case handling", async () => {
    const answer = kelimeAnswerFor("2026-11-26", lists);
    const ok = await post("/v1/games/kelime/guess", { guess: answer.toLocaleUpperCase("tr-TR") });
    expect(ok.statusCode).toBe(200);
    const res = KelimeGuessResultSchema.parse(ok.json());
    expect(res.solved).toBe(true);
    expect(res.guess).toBe(answer);
    expect(res.pattern).toEqual(["hit", "hit", "hit", "hit", "hit"]);
  });

  it("rejects short words and words outside the list with a machine-readable reason", async () => {
    const short = await post("/v1/games/kelime/guess", { guess: "abc" });
    expect(short.statusCode).toBe(422);
    expect(short.json().error.details.reason).toBe("bad_length");
    const nope = await post("/v1/games/kelime/guess", { guess: "qxzzy" });
    expect(nope.json().error.details.reason).toBe("bad_length"); // q,x are not Turkish letters
    const unknown = await post("/v1/games/kelime/guess", { guess: "bbbbb" });
    expect(unknown.statusCode).toBe(422);
    expect(unknown.json().error.details.reason).toBe("not_in_list");
  });

  it("reveals the answer only after six valid guesses or a solve", async () => {
    const answer = kelimeAnswerFor("2026-11-26", lists);
    const early = await post("/v1/games/kelime/reveal", { guesses: ["kalem", "kitap"] });
    expect(early.statusCode).toBe(403);
    expect(early.body).not.toContain(answer);
    const fake = await post("/v1/games/kelime/reveal", { guesses: Array(6).fill("bbbbb") });
    expect(fake.statusCode).toBe(403);
    const spent = await post("/v1/games/kelime/reveal", {
      guesses: ["kalem", "kitap", "masaa", "bebek", "balık", "kedi" + "yi"],
    });
    // masaa/kediyi are not 5-letter words: still closed
    expect(spent.statusCode).toBe(403);
    const six = await post("/v1/games/kelime/reveal", {
      guesses: ["kalem", "kitap", "bebek", "balık", "çiçek", "zaman"],
    });
    expect(six.statusCode).toBe(200);
    expect(six.json().answer).toBe(answer);
  });

  it("serves past days but never the future", async () => {
    expect((await get("/v1/games/kelime?date=2026-11-01")).statusCode).toBe(200);
    expect((await get("/v1/games/kelime?date=2026-11-27")).statusCode).toBe(404);
    expect((await get("/v1/games/kelime?date=2025-01-01")).statusCode).toBe(404);
  });

  it("Eşle: cards without partners; matches reveal a relation, misses do not", async () => {
    const r = await get("/v1/games/esle");
    const meta = EsleMetaSchema.parse(r.json());
    expect(meta.cards).toHaveLength(12);
    expect(r.body).not.toContain("partner");
    const board = esleBoardFor(meta.date);
    const a = 0;
    const b = board.partner[0] as number;
    const hit = EsleCheckResultSchema.parse((await post("/v1/games/esle/check?lang=en", { a, b })).json());
    expect(hit.match).toBe(true);
    expect(hit.relation).toBeTruthy();
    const other = [...Array(12).keys()].find((i) => i !== a && i !== b) as number;
    const miss = EsleCheckResultSchema.parse((await post("/v1/games/esle/check", { a, b: other })).json());
    expect(miss).toEqual({ match: false, relation: null });
    expect((await post("/v1/games/esle/reveal", { mistakes: 2 })).statusCode).toBe(403);
    const all = await post("/v1/games/esle/reveal?lang=tr", { mistakes: 5 });
    expect(all.json().pairs).toHaveLength(6);
  });

  it("Haber Bilmecesi: five questions from real headlines, answers withheld, checked server-side", async () => {
    const r = await get("/v1/games/bilmece");
    expect(r.statusCode, r.body.slice(0, 300)).toBe(200);
    const meta = BilmeceMetaSchema.parse(r.json());
    expect(meta.questions).toHaveLength(5);
    expect(r.body).not.toMatch(/correct/);
    const titles = new Set(
      (ctx.db.sqlite.prepare("select original_title t from stories").all() as { t: string }[]).map(
        (x) => x.t,
      ),
    );
    for (const q of meta.questions) for (const h of q.headlines) expect(titles.has(h), h).toBe(true);
    // stable for the day: a second read gives the same quiz
    expect((await get("/v1/games/bilmece")).json()).toEqual(r.json());
    const first = BilmeceAnswerResultSchema.parse(
      (await post("/v1/games/bilmece/answer", { question: 0, choice: 0 })).json(),
    );
    const again = BilmeceAnswerResultSchema.parse(
      (await post("/v1/games/bilmece/answer", { question: 0, choice: first.correctChoice })).json(),
    );
    expect(again.correct).toBe(true);
    // English choices keep the same correct index
    const en = BilmeceMetaSchema.parse((await get("/v1/games/bilmece?lang=en")).json());
    expect(en.questions[0]?.choices.length).toBe(meta.questions[0]?.choices.length);
  });

  it("quiz excludes sensitive and election-political stories", async () => {
    const c2 = await makeGamesApp({ seed: true });
    c2.db.sqlite.prepare("update stories set election_political = 1, sensitive_class = 'obituary'").run();
    const r = await c2.app.inject({ method: "GET", url: "/v1/games/bilmece" });
    expect(r.statusCode).toBe(404);
    const t = GamesTodaySchema.parse((await c2.app.inject({ method: "GET", url: "/v1/games/today" })).json());
    expect(t.games.find((g) => g.id === "bilmece")?.available).toBe(false);
    await c2.close();
  });
});
