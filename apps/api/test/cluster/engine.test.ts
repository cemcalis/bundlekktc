import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AdaDb } from "../../src/db";
import { createTestDb } from "../../src/db/testing";
import { clusterBatch, mergeStories, splitArticle } from "../../src/modules/cluster";
import { numbersOf, placesOf, tokenize } from "../../src/modules/cluster/text";
import { addArticle, addSource, BASE } from "./helpers";

let h: AdaDb;
beforeEach(async () => {
  h = await createTestDb();
  addSource(h, "ajans", { weight: 0.9, kind: "agency" });
  addSource(h, "portal", { weight: 0.5 });
  addSource(h, "tr1", { weight: 0.7, region: "tr" });
});
afterEach(() => h.close());

const story = (id: string) =>
  h.sqlite
    .prepare("SELECT * FROM stories WHERE id = (SELECT story_id FROM articles WHERE id = ?)")
    .get(id) as Record<string, unknown>;

describe("text helpers", () => {
  it("tokenizes with folding, stopwords and prefix stems", () => {
    expect(tokenize("Girne’de Kıbrıs’ın en büyük yangını ve itfaiye")).toEqual([
      "girne",
      "kibri",
      "buyuk",
      "yangi",
      "itfai",
    ]);
  });
  it("extracts numbers and places", () => {
    expect([...numbersOf("3 kişi yaralandı, 1.250 TL")].sort()).toEqual(["1250", "3"]);
    expect([...placesOf("Güzelyurt’ta ve Mağusa’da")].sort()).toEqual(["gazimagusa", "guzelyurt"]);
  });
});

describe("clusterBatch", () => {
  it("groups paraphrased reports, fills story fields and picks a lead", () => {
    const a = addArticle(h, {
      source: "portal",
      title: "Girne’de otelde yangın çıktı",
      excerpt: "Sahildeki otelde yangın itfaiye tarafından söndürüldü.",
      at: BASE,
      category: "yasam",
    });
    const b = addArticle(h, {
      source: "ajans",
      title: "Girne’deki otel yangını kontrol altına alındı",
      excerpt: "Sahildeki otelde çıkan yangına itfaiye müdahale etti.",
      at: BASE + 15 * 60_000,
      image: true,
    });
    const stats = clusterBatch(h);
    expect(stats).toMatchObject({ processed: 2, joined: 1, created: 1 });
    const s = story(a);
    expect(story(b).id).toBe(s.id);
    expect(s).toMatchObject({ article_count: 2, source_count: 2, state: "visible", region: "kktc" });
    expect(s.first_article_id).toBe(a); // earliest
    expect(s.lead_article_id).toBe(b); // agency weight + image beat earliness
    expect(s.original_title).toBe("Girne’deki otel yangını kontrol altına alındı");
    expect(JSON.parse(s.districts as string)).toEqual(["girne"]);
    expect(s.first_published_at).toBe(new Date(BASE).toISOString());
    expect(s.last_published_at).toBe(new Date(BASE + 15 * 60_000).toISOString());
    expect(s.title_fold).toContain("otel");
  });

  it("is idempotent", () => {
    addArticle(h, { source: "portal", title: "Üniversite burs başvuruları başladı", at: BASE });
    clusterBatch(h);
    const again = clusterBatch(h);
    expect(again.processed).toBe(0);
    expect((h.sqlite.prepare("SELECT count(*) AS n FROM stories").get() as { n: number }).n).toBe(1);
  });

  it("does not merge across the 48 hour window or across languages (identical text from another region is a republish)", () => {
    const t = "Girne’de otelde yangın çıktı";
    const x = addArticle(h, { source: "portal", title: t, excerpt: "Yangın söndürüldü.", at: BASE });
    const old = addArticle(h, {
      source: "ajans",
      title: t,
      excerpt: "Yangın söndürüldü.",
      at: BASE + 50 * 3_600_000,
    });
    const en = addArticle(h, {
      source: "portal",
      title: t,
      excerpt: "Yangın söndürüldü.",
      at: BASE,
      lang: "en",
    });
    const wd = addArticle(h, {
      source: "portal",
      title: t,
      excerpt: "Yangın söndürüldü.",
      at: BASE,
      region: "world",
    });
    clusterBatch(h);
    const ids = new Set([x, old, en, wd].map((i) => story(i).id));
    // 48 h window and language are hard walls. The identical headline + text from another region is a republish of
    // the same item (the pair model treats a KKTC/world split as weak evidence only when the text differs).
    expect(story(old).id).not.toBe(story(x).id);
    expect(story(en).id).not.toBe(story(x).id);
    expect(ids.size).toBe(3);
    expect(story(wd).id).toBe(story(x).id);
  });

  it("allows kktc and tr to merge only with strong similarity", () => {
    const x = addArticle(h, {
      source: "portal",
      title: "Merkez Bankası politika faizini yüzde 40’ta sabit tuttu",
      excerpt: "Kurul faiz kararını açıkladı.",
      at: BASE,
    });
    const y = addArticle(h, {
      source: "tr1",
      title: "Merkez Bankası politika faizini yüzde 40’ta sabit tuttu",
      excerpt: "Kurul faiz kararını açıkladı.",
      at: BASE + 600_000,
      region: "tr",
    });
    clusterBatch(h);
    expect(story(x).id).toBe(story(y).id);
  });

  it("votes category by source weight", () => {
    addArticle(h, {
      source: "portal",
      title: "Derbi maçının hakemleri belli oldu",
      excerpt: "Cumartesi günü oynanacak derbi için hakemler açıklandı.",
      at: BASE,
      category: "gundem",
    });
    const b = addArticle(h, {
      source: "ajans",
      title: "Derbi maçının hakemleri açıklandı",
      excerpt: "Cumartesi günü oynanacak derbi için hakem kadrosu belli oldu.",
      at: BASE + 60_000,
      category: "spor",
    });
    clusterBatch(h);
    expect(story(b).category).toBe("spor");
  });

  it("hidden articles are skipped and merge/split work", () => {
    const hidden = addArticle(h, { source: "portal", title: "Gizli haber", at: BASE, state: "hidden" });
    const a = addArticle(h, {
      source: "portal",
      title: "Elektrik kesintisi Lefkoşa’da yarın",
      excerpt: "Bakım çalışması.",
      at: BASE,
    });
    const c = addArticle(h, {
      source: "ajans",
      title: "Spor salonu açıldı",
      excerpt: "Yeni tesis hizmete girdi.",
      at: BASE + 60_000,
    });
    clusterBatch(h);
    expect(h.sqlite.prepare("SELECT story_id FROM articles WHERE id = ?").get(hidden)).toEqual({
      story_id: null,
    });
    const sa = story(a).id as string;
    const sc = story(c).id as string;
    expect(sa).not.toBe(sc);
    mergeStories(h, sa, sc);
    expect(story(c).id).toBe(sa);
    expect(h.sqlite.prepare("SELECT state, merged_into FROM stories WHERE id = ?").get(sc)).toEqual({
      state: "merged",
      merged_into: sa,
    });
    expect(story(a).article_count).toBe(2);
    const fresh = splitArticle(h, c);
    expect(fresh).not.toBe(sa);
    expect(story(c).article_count).toBe(1);
    expect(story(a).article_count).toBe(1);
  });

  it("assigns rule-based topics from aliases", () => {
    h.sqlite
      .prepare(
        "INSERT INTO topics (id, slug, kind, name_tr, name_en, aliases, seeded, created_at) VALUES ('t1','elektrik','theme','Elektrik','Electricity','[\"kibtek\"]',1,'x')",
      )
      .run();
    const a = addArticle(h, { source: "portal", title: "Kıb-Tek elektrik kesintisi duyurdu", at: BASE });
    clusterBatch(h);
    const rows = h.sqlite.prepare("SELECT topic_id FROM story_topics WHERE story_id = ?").all(story(a).id);
    expect(rows).toEqual([{ topic_id: "t1" }]);
  });
});
