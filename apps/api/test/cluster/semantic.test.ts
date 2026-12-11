import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AdaDb } from "../../src/db";
import { createTestDb } from "../../src/db/testing";
import { type BorderlinePair, clusterBatch, clusterCycle } from "../../src/modules/cluster";
import {
  backfillEmbeddings,
  contentHash,
  embedPending,
  embedTextOf,
  FakeEmbedder,
  loadEmbeddings,
  storeEmbeddings,
} from "../../src/modules/dedupe/embed";
import { buildDoc, Idf } from "../../src/modules/dedupe/features";
import {
  applyVetoes,
  type JudgeClient,
  judgePair,
  loadJudgments,
  parseJudge,
} from "../../src/modules/dedupe/judge";
import { minhash, minhashJaccard } from "../../src/modules/dedupe/minhash";
import { decidePair, WEIGHTS_EMB } from "../../src/modules/dedupe/model";
import { numberWordsToDigits, objectCountsOf } from "../../src/modules/dedupe/numwords";
import { corpusOf, loadFixtureVectors, loadPairs } from "../../src/modules/dedupe/pairs";
import { decodeF16, encodeF16, normalize, VecIndex, vecRegistry } from "../../src/modules/dedupe/vec";
import { addArticle, addSource, BASE } from "./helpers";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = resolve(here, "../fixtures/dedupe");

const input = (id: string, title: string, excerpt = "", extra: Record<string, unknown> = {}) => ({
  id,
  lang: "tr",
  region: "kktc",
  publishedAt: BASE,
  title,
  excerpt,
  sourceId: id,
  url: `https://${id}.example/x`,
  ...extra,
});

describe("vectors", () => {
  it("float16 BLOB round-trips a unit vector with tiny error", () => {
    const v = normalize(Float32Array.from({ length: 1024 }, (_, i) => Math.sin(i * 1.7) + (i % 7) * 0.1));
    const back = decodeF16(encodeF16(v));
    let dot = 0;
    for (let i = 0; i < v.length; i++) dot += (v[i] as number) * (back[i] as number);
    expect(back.length).toBe(1024);
    expect(dot).toBeGreaterThan(0.99999);
    expect(encodeF16(v).length).toBe(2048);
  });
  it("brute-force index returns the nearest neighbours best first and skips the query id", () => {
    const idx = new VecIndex(3, 2);
    idx.add("x", normalize(Float32Array.of(1, 0, 0)));
    idx.add("y", normalize(Float32Array.of(0.9, 0.1, 0)));
    idx.add("z", normalize(Float32Array.of(0.3, 0.7, 0)));
    idx.add("w", normalize(Float32Array.of(0, 0, 1)));
    const r = idx.search(normalize(Float32Array.of(1, 0, 0)), 2, "x");
    expect(r.map((n) => n.id)).toEqual(["y", "z"]);
    expect(idx.search(normalize(Float32Array.of(1, 0, 0)), 5, undefined, 0.5).map((n) => n.id)).toEqual([
      "x",
      "y",
    ]);
  });
});

describe("number words and counted objects", () => {
  it("normalises Turkish and English number words, ambiguous ones only before a counted noun", () => {
    expect(numberWordsToDigits("bes tanker vuruldu", "tr")).toBe("5 tanker vuruldu");
    expect(numberWordsToDigits("bir tanker vuruldu", "tr")).toBe("1 tanker vuruldu");
    expect(numberWordsToDigits("bir ilcede kar", "tr")).toBe("bir ilcede kar");
    expect(numberWordsToDigits("yirmi bes kisi gozaltina alindi", "tr")).toBe("25 kisi gozaltina alindi");
    expect(numberWordsToDigits("balikci yedi", "tr")).toBe("balikci yedi");
    expect(numberWordsToDigits("one tanker hit, two killed", "en")).toBe("1 tanker hit, 2 killed");
  });
  it("one tanker vs five tankers is a count conflict, never a merge", () => {
    const a = buildDoc(
      input(
        "a",
        "Karadeniz'de bir tanker vuruldu",
        "Karadeniz'de seyreden tanker saldırıda hasar gördü, mürettebat kurtarıldı.",
      ),
    );
    const b = buildDoc(
      input(
        "b",
        "Karadeniz'de beş tanker vuruldu",
        "Karadeniz'de seyreden tanker saldırıda hasar gördü, mürettebat kurtarıldı.",
      ),
    );
    expect(objectCountsOf(numberWordsToDigits("bir tanker vuruldu", "tr")).get("tanker")).toEqual(
      new Set(["1"]),
    );
    const idf = new Idf();
    idf.add(a);
    idf.add(b);
    const d = decidePair(a, b, idf);
    expect(d.rule).toBe("count-object");
    expect(d.verdict).not.toBe("same");
  });
});

describe("vector registry", () => {
  it("docs built elsewhere (feed-level duplicate net) pick up a stored embedding by article id", () => {
    const v = normalize(Float32Array.from({ length: 8 }, (_, i) => i + 1));
    vecRegistry.set("reg-article", v);
    expect(buildDoc(input("reg-article", "Başlık")).vec).toBe(v);
    expect(buildDoc(input("other-article", "Başlık")).vec).toBeNull();
  });
});

describe("MinHash wire copy", () => {
  const lead =
    "Cumhurbaşkanı yardımcısı açıklamasında önümüzdeki hafta başlayacak yeni dönemde kamu kurumlarının dijital dönüşüm çalışmalarını hızlandıracağını ve vatandaşların işlemlerini tek noktadan yapabileceğini söyledi";
  const words = (s: string) => s.toLowerCase().split(/\s+/);
  it("tolerates one changed word, rejects unrelated text", () => {
    const a = minhash(words(lead));
    const b = minhash(words(lead.replace("hızlandıracağını", "artıracağını")));
    const c = minhash(
      words(
        "Gece saatlerinde Girne yolunda meydana gelen trafik kazasında iki araç çarpıştı sürücülerden biri hafif yaralandı hastaneye kaldırıldı ve ifadesi alındı",
      ),
    );
    expect(minhashJaccard(a, b)).toBeGreaterThan(0.72);
    expect(minhashJaccard(a, c)).toBeLessThan(0.15);
    expect(minhash(words("çok kısa metin"))).toBeNull();
  });
  it("a repost with one word changed in headline and lead is the same story (wire-copy rule)", () => {
    const x = buildDoc(input("sozcu", "Merkez Bankası faiz kararını açıkladı", lead));
    const y = buildDoc(
      input(
        "ahaber",
        "Merkez Bankası faiz kararını duyurdu",
        lead.replace("hızlandıracağını", "artıracağını"),
      ),
    );
    const idf = new Idf();
    idf.add(x);
    idf.add(y);
    const d = decidePair(x, y, idf);
    expect(d.verdict).toBe("same");
  });
});

describe("pair model with stored embeddings (offline vectors)", () => {
  const pairs = loadPairs(`${FIX}/pairs.jsonl`);
  const vectors = loadFixtureVectors(`${FIX}/vectors.json`);
  it("fixture vectors are present and 1024-d unit vectors", () => {
    expect(vectors).not.toBeNull();
    const v = [...(vectors as Map<string, Float32Array>).values()][0] as Float32Array;
    expect(v.length).toBe(1024);
    expect(Math.abs(v.reduce((s, x) => s + x * x, 0) - 1)).toBeLessThan(1e-2);
  });
  it("embeddings keep merge precision >= 0.99 and lift recall(s) over the algorithmic model", () => {
    const run = (vec: boolean) => {
      const { docs, idf } = corpusOf(pairs, vec ? vectors : null);
      let merged = 0;
      let fp = 0;
      let tp = 0;
      for (const p of pairs) {
        const d = decidePair(docs.get(p.a.id) as never, docs.get(p.b.id) as never, idf);
        if (d.verdict !== "same") continue;
        merged++;
        if (p.label === "n") fp++;
        if (p.label === "s") tp++;
      }
      return { prec: 1 - fp / merged, rec: tp / pairs.filter((p) => p.label === "s").length };
    };
    const algo = run(false);
    const emb = run(true);
    expect(algo.prec).toBeGreaterThanOrEqual(0.99);
    expect(emb.prec).toBeGreaterThanOrEqual(0.99);
    expect(emb.rec).toBeGreaterThan(algo.rec);
    expect(WEIGHTS_EMB.embS).toBeGreaterThan(0);
  });
});

describe("embedding store (fake embedder, offline)", () => {
  let h: AdaDb;
  beforeEach(async () => {
    h = await createTestDb();
    addSource(h, "a");
  });
  afterEach(() => h.close());

  it("is incremental, cached by content hash and refreshes an edited headline", async () => {
    const emb = new FakeEmbedder();
    const id1 = addArticle(h, {
      source: "a",
      title: "Girne'de yangın çıktı",
      excerpt: "Bir evde yangın çıktı.",
      at: BASE,
    });
    const id2 = addArticle(h, {
      source: "a",
      title: "Lefkoşa'da kaza",
      excerpt: "İki araç çarpıştı.",
      at: BASE + 60_000,
    });
    const s1 = await embedPending(h.sqlite, emb);
    expect(s1.embedded).toBe(2);
    expect((await embedPending(h.sqlite, emb)).embedded).toBe(0);
    const vecs = loadEmbeddings(h.sqlite, [id1, id2], emb.model);
    expect(vecs.size).toBe(2);
    const row = h.sqlite
      .prepare("SELECT dim, model, recipe, content_hash AS h FROM article_embeddings WHERE article_id = ?")
      .get(id1) as {
      dim: number;
      model: string;
      h: string;
    };
    expect(row.dim).toBe(256);
    expect(row.h).toBe(
      contentHash(
        emb.model,
        embedTextOf({ title: "Girne'de yangın çıktı", excerpt: "Bir evde yangın çıktı." }),
      ),
    );
    // publisher edits the headline: the vector is recomputed, the untouched one is not
    h.sqlite
      .prepare("UPDATE articles SET title = ?, updated_at = ? WHERE id = ?")
      .run("Girne'de büyük yangın", new Date(Date.now() + 5000).toISOString(), id1);
    const s2 = await embedPending(h.sqlite, emb);
    expect(s2.embedded).toBe(1);
    const bf = await backfillEmbeddings(h.sqlite, emb);
    expect(bf.embedded).toBe(0);
  });

  it("a failing embedder never throws (the pipeline just runs algorithmically)", async () => {
    addArticle(h, { source: "a", title: "Haber", excerpt: "x", at: BASE });
    const broken = {
      model: "broken",
      embed: async () => {
        throw new Error("ollama down");
      },
    };
    const s = await embedPending(h.sqlite, broken);
    expect(s.failed).toBe(1);
    expect(s.embedded).toBe(0);
  });
});

describe("judge", () => {
  it("parses strict JSON and tolerant variants", () => {
    expect(parseJudge('{"same_event": true, "reason": "same arrest"}').verdict).toBe("same");
    expect(parseJudge('{"same_event": false, "reason": "x"}').verdict).toBe("different");
    expect(parseJudge('{"same_event": "development", "reason": "x"}').verdict).toBe("development");
    expect(parseJudge('```json\n{"same_event": "true", "reason": "x"}\n```').verdict).toBe("same");
    expect(parseJudge("no json here").verdict).toBeNull();
  });

  const mkD = (o: Record<string, unknown>) => ({
    f: {
      dtHours: 3,
      placeConf: false,
      dateConf: false,
      seriesConf: false,
      seriesSame: false,
      entConf: false,
      entConfW: 0,
      langSame: true,
      embCos: 0.8,
      classConf: false,
      classShared: ["arrest"],
      entSharedW: 1,
      numConf: false,
      unitConf: false,
      objConf: false,
      ...o,
    },
    rule: null,
  });
  const f = (o: Record<string, unknown>) => mkD(o) as never;
  it("vetoes run AFTER the judge: numbers block 'same' but not 'development'; places, dates, windows block both", () => {
    expect(applyVetoes("same", f({})).final).toBe("same");
    expect(applyVetoes("same", f({ numConf: true }))).toEqual({ final: "different", vetoed: "number" });
    // a development needs strong corroboration (calibrated gate); a different count is exactly what it is allowed to carry only
    // when nothing else conflicts, so a count conflict is held back here too
    expect(applyVetoes("development", f({ entShared: 1 })).final).toBe("development");
    expect(applyVetoes("development", f({ entShared: 0 })).vetoed).toBe("development-gate");
    expect(applyVetoes("development", f({ entShared: 1, embCos: 0.6 })).vetoed).toBe("development-gate");
    expect(applyVetoes("same", f({ numConf: true, numNear: true })).final).toBe("same");
    expect(applyVetoes("development", f({ placeConf: true, entShared: 1 })).vetoed).toBe("place");
    expect(applyVetoes("same", f({ dateConf: true })).vetoed).toBe("date");
    expect(applyVetoes("same", f({ dtHours: 60 })).vetoed).toBe("window");
    expect(applyVetoes("same", f({ entConf: true, entConfW: 1, embCos: 0.7 })).vetoed).toBe("people");
    expect(applyVetoes("same", f({ entConf: true, entConfW: 1, embCos: 0.85 })).final).toBe("same");
    expect(applyVetoes("same", f({ langSame: false, embCos: 0.4 })).vetoed).toBe("language");
    expect(applyVetoes("different", f({})).final).toBe("different");
  });

  it("judgePair never throws and records the veto", async () => {
    const client: JudgeClient = {
      model: "fake",
      complete: async () => '{"same_event": true, "reason": "r"}',
    };
    const side = (id: string) => ({ id, title: "t", excerpt: "e", at: "2026-11-26T06:00:00.000Z" });
    const j = await judgePair(client, side("a"), side("b"), { ...mkD({ numConf: true }), p: 0.6 } as never);
    expect(j.llm).toBe("same");
    expect(j.final).toBe("different");
    expect(j.vetoed).toBe("number");
    const bad = await judgePair(
      {
        model: "x",
        complete: async () => {
          throw new Error("down");
        },
      },
      side("a"),
      side("b"),
      { ...mkD({}), p: 0.6 } as never,
    );
    expect(bad.final).toBe("different");
    expect(bad.reason.startsWith("error:")).toBe(true);
  });
});

describe("cluster cycle: embeddings + judge on a paraphrase pair", () => {
  let h: AdaDb;
  beforeEach(async () => {
    h = await createTestDb();
    for (const s of ["a", "b", "c"]) addSource(h, s);
  });
  afterEach(() => h.close());
  const storyOf = (id: string) =>
    (h.sqlite.prepare("SELECT story_id FROM articles WHERE id = ?").get(id) as { story_id: string }).story_id;

  // two paraphrases with (almost) no shared words, stored as near-identical vectors
  const mk = () => {
    const a = addArticle(h, {
      source: "a",
      title: "Bakanlıktan okul servislerine yeni denetim kararı",
      excerpt: "Eğitim Bakanlığı servis araçlarında sıkı kontrol uygulayacak.",
      at: BASE,
    });
    const b = addArticle(h, {
      source: "b",
      title: "Öğrenci taşıyan minibüsler artık mercek altında",
      excerpt: "Yetkililer okul taşıtlarının her sabah teknik muayeneden geçeceğini duyurdu.",
      at: BASE + 3_600_000,
    });
    const v = normalize(Float32Array.from({ length: 64 }, (_, i) => Math.cos(i)));
    const v2 = normalize(Float32Array.from({ length: 64 }, (_, i) => Math.cos(i) + 0.05 * Math.sin(3 * i)));
    storeEmbeddings(h.sqlite, "bge-m3", [
      { id: a, hash: "x", vec: v },
      { id: b, hash: "y", vec: v2 },
    ]);
    return { a, b };
  };

  it("without embedder or judge a cycle equals the plain batch", async () => {
    const { a, b } = mk();
    const r = await clusterCycle(h, {});
    expect(r.judged).toBe(0);
    expect(r.cluster.processed).toBe(2);
    expect(storyOf(a)).not.toBe(storyOf(b));
  });

  it("a borderline pair is judged, audited and linked when the judge approves; a veto keeps it apart", async () => {
    const { a, b } = mk();
    const asked: string[] = [];
    const judge: JudgeClient = {
      model: "fake-judge",
      complete: async (_s, u) => {
        asked.push(u);
        return '{"same_event": true, "reason": "same announcement"}';
      },
    };
    // the engine only queues pairs the pair model finds plausible but unsure
    const collect = new Map<string, BorderlinePair>();
    clusterBatch(h, { collectBorderline: collect });
    expect(collect.size).toBe(1);
    h.sqlite.prepare("UPDATE articles SET story_id = NULL").run();
    h.sqlite.exec("DELETE FROM story_articles; DELETE FROM stories");
    const r = await clusterCycle(h, { judge, judgeCap: 5 });
    expect(r.judged).toBe(1);
    expect(r.linked.same).toBe(1);
    expect(asked[0]).toContain("Headline:");
    expect(storyOf(a)).toBe(storyOf(b));
    const log = h.sqlite.prepare("SELECT llm_verdict, final, model, vetoed FROM dedupe_judgments").all() as {
      llm_verdict: string;
      final: string;
      model: string;
      vetoed: string | null;
    }[];
    expect(log).toEqual([{ llm_verdict: "same", final: "same", model: "fake-judge", vetoed: null }]);
    expect(loadJudgments(h.sqlite, "0000").size).toBe(1);
    // cached: a second cycle asks nothing
    await clusterCycle(h, { judge });
    expect(asked.length).toBe(1);
  });

  it("the cap limits judge calls per run", async () => {
    for (let i = 0; i < 4; i++) {
      const x = addArticle(h, {
        source: "a",
        title: `Kıbrıs konu${i} başlık${i} farklı${i}`,
        excerpt: `metin${i} ayrı${i} anlatım${i}`,
        at: BASE + i * 1000,
      });
      const y = addArticle(h, {
        source: "b",
        title: `Ada gelişme${i} başka${i} söz${i}`,
        excerpt: `içerik${i} yine${i} değişik${i}`,
        at: BASE + i * 1000 + 500,
      });
      const v = normalize(Float32Array.from({ length: 64 }, (_, k) => Math.cos(k * (i + 1))));
      storeEmbeddings(h.sqlite, "bge-m3", [
        { id: x, hash: "x", vec: v },
        { id: y, hash: "y", vec: v },
      ]);
    }
    let calls = 0;
    const judge: JudgeClient = {
      model: "cap",
      complete: async () => {
        calls++;
        return '{"same_event": false, "reason": "r"}';
      },
    };
    const r = await clusterCycle(h, { judge, judgeCap: 2 });
    expect(r.borderline).toBeGreaterThan(2);
    expect(calls).toBe(2);
  });
});
