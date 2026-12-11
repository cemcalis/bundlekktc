import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import type { AdaDb } from "../../src/db";
import { createTestDb } from "../../src/db/testing";
import { possibleDuplicates } from "../../src/modules/cluster";
import { pinApart } from "../../src/modules/cluster/pins";
import { createStoryFor, recomputeStory } from "../../src/modules/cluster/service";
import { storeEmbeddings } from "../../src/modules/dedupe/embed";
import { normalize } from "../../src/modules/dedupe/vec";
import { addArticle, addSource, BASE } from "./helpers";

const TOKEN = "test-admin-token-0123456789";
let h: AdaDb;
beforeEach(async () => {
  h = await createTestDb();
  for (const s of ["a", "b", "c"]) addSource(h, s);
});
afterEach(() => h.close());

/** Two single-article stories created directly (the engine would have merged obvious twins; this is the leftover). */
function twoStories(titleA: string, titleB: string, exA = "", exB = "") {
  const a = addArticle(h, { source: "a", title: titleA, excerpt: exA, at: BASE });
  const b = addArticle(h, { source: "b", title: titleB, excerpt: exB, at: BASE + 3_600_000 });
  const sa = createStoryFor(h, a);
  const sb = createStoryFor(h, b);
  recomputeStory(h, sa);
  recomputeStory(h, sb);
  return { a, b, sa, sb };
}

describe("possible duplicates (admin list)", () => {
  it("lists identical headlines and suggests folding the smaller story into the bigger one", () => {
    const { sa, sb } = twoStories(
      "Lefkoşa'da büyük yangın çıktı itfaiye müdahale etti",
      "Lefkoşa'da büyük yangın çıktı itfaiye müdahale etti",
    );
    const r = possibleDuplicates(h, { now: BASE + 7_200_000 });
    expect(r).toHaveLength(1);
    expect(r[0]?.kind).toBe("headline");
    expect(new Set([r[0]?.suggest.from, r[0]?.suggest.into])).toEqual(new Set([sa, sb]));
  });

  it("finds paraphrases by embedding closeness and honours 'keep apart' pins", () => {
    const { a, b } = twoStories("Okul servislerine yeni denetim", "Öğrenci minibüsleri mercek altında");
    const v = normalize(Float32Array.from({ length: 64 }, (_, i) => Math.cos(i)));
    storeEmbeddings(h.sqlite, "bge-m3", [
      { id: a, hash: "x", vec: v },
      { id: b, hash: "y", vec: v },
    ]);
    const r = possibleDuplicates(h, { now: BASE + 7_200_000 });
    expect(r.map((x) => x.kind)).toEqual(["meaning"]);
    expect(r[0]?.score).toBeGreaterThan(0.99);
    pinApart(h.sqlite, a, [b]);
    expect(possibleDuplicates(h, { now: BASE + 7_200_000 })).toHaveLength(0);
  });

  it("unrelated stories are not listed", () => {
    twoStories("Girne'de kaza", "Borsa güne yükselişle başladı");
    expect(possibleDuplicates(h, { now: BASE + 7_200_000 })).toHaveLength(0);
  });
});

describe("GET /v1/admin/duplicates and /v1/admin/dedupe/judgments", () => {
  let app: App;
  beforeEach(async () => {
    app = await buildApp({
      db: h,
      config: { NODE_ENV: "test", ADA_ADMIN_TOKEN: TOKEN, ADA_ELECTION_MODE: false },
    } as never);
    await app.ready();
  });
  afterEach(async () => {
    await app.close();
  });
  it("needs the admin token", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/admin/duplicates" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/admin/dedupe/judgments" })).statusCode).toBe(401);
  });
  it("returns the candidates and the (empty) audit log for the admin", async () => {
    twoStories(
      "Lefkoşa'da büyük yangın çıktı itfaiye müdahale etti",
      "Lefkoşa'da büyük yangın çıktı itfaiye müdahale etti",
    );
    const headers = { authorization: `Bearer ${TOKEN}` };
    const d = await app.inject({ method: "GET", url: "/v1/admin/duplicates?days=7", headers });
    expect(d.statusCode).toBe(200);
    const j = await app.inject({ method: "GET", url: "/v1/admin/dedupe/judgments", headers });
    expect(j.statusCode).toBe(200);
    expect(j.json().items).toEqual([]);
  });
});
