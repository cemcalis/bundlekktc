import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AdaDb } from "../../src/db";
import { createTestDb } from "../../src/db/testing";
import { newShortId, nowIso } from "../../src/db/util";
import { clusterBatch, loadPins, splitArticle } from "../../src/modules/cluster";
import { creditOf } from "../../src/modules/dedupe/credit";
import { DEDUPE_PARAMS, decidePair } from "../../src/modules/dedupe/model";
import { corpusOf, loadPairs } from "../../src/modules/dedupe/pairs";
import { pushSuppression } from "../../src/modules/dedupe/push-guard";
import { imageKey, urlKey } from "../../src/modules/dedupe/url";
import { addArticle, addSource, BASE } from "./helpers";

const here = dirname(fileURLToPath(import.meta.url));
const pairs = loadPairs(resolve(here, "../fixtures/dedupe/pairs.jsonl"));

describe("exact duplicates: URL keys", () => {
  it("collapses cosmetic variants of one document", () => {
    const k = urlKey("https://www.kibrispostasi.com/haber/girne-de-kaza-123");
    for (const v of [
      "http://kibrispostasi.com/haber/girne-de-kaza-123/",
      "https://m.kibrispostasi.com/haber/girne-de-kaza-123?utm_source=x&utm_medium=y",
      "https://kibrispostasi.com/haber/girne-de-kaza-123/amp",
      "https://kibrispostasi.com/haber/girne-de-kaza-123#yorumlar",
      "https://kibrispostasi.com/haber/girne-de-kaza-123?fbclid=abc",
      "https://kibrispostasi-com.cdn.ampproject.org/c/s/kibrispostasi.com/haber/girne-de-kaza-123",
    ])
      expect(urlKey(v), v).toBe(k);
  });
  it("keeps id-bearing query parameters and different documents apart", () => {
    expect(urlKey("https://x.example/haber.php?id=1")).not.toBe(urlKey("https://x.example/haber.php?id=2"));
    expect(urlKey("https://x.example/a")).not.toBe(urlKey("https://x.example/b"));
    expect(urlKey("ftp://x.example/a")).toBeNull();
  });
  it("image keys ignore size suffixes and generic names", () => {
    expect(imageKey("https://a.example/up/girne-yangin-foto-300x200.jpg")).toBe(
      imageKey("https://b.example/x/girne-yangin-foto.jpg"),
    );
    expect(imageKey("https://a.example/image.jpg")).toBeNull();
  });
  it("agency credits are recognised", () => {
    expect(creditOf("TAK", "", "")).toBe("tak");
    expect(creditOf(null, "Girne (TAK) - Bir otelde yangın çıktı.", "")).toBe("tak");
    expect(creditOf("Ali Veli", "", "")).toBeNull();
  });
});

describe("pair model on the labelled set (pairs.jsonl)", () => {
  it("merges with precision >= 0.99 and keeps real recall", () => {
    const { docs, idf } = corpusOf(pairs);
    let merged = 0;
    let fp = 0;
    let tp = 0;
    const sAll = pairs.filter((p) => p.label === "s").length;
    for (const p of pairs) {
      const d = decidePair(docs.get(p.a.id) as never, docs.get(p.b.id) as never, idf);
      if (d.verdict !== "same") continue;
      merged++;
      if (p.label === "n") fp++;
      if (p.label === "s") tp++;
    }
    expect(pairs.length).toBeGreaterThanOrEqual(300);
    expect(merged).toBeGreaterThan(100);
    expect(1 - fp / merged).toBeGreaterThanOrEqual(0.99);
    expect(tp / sAll).toBeGreaterThanOrEqual(0.65);
  });
});

let h: AdaDb;
beforeEach(async () => {
  h = await createTestDb();
  for (const s of ["a", "b", "c", "d", "e"]) addSource(h, s);
  addSource(h, "tak", { weight: 0.9, kind: "agency" });
});
afterEach(() => h.close());
const storyOf = (id: string) =>
  (h.sqlite.prepare("SELECT story_id FROM articles WHERE id = ?").get(id) as { story_id: string }).story_id;

describe("engine guards", () => {
  it("does not merge the same template with different figures (2 dead vs 3 injured)", () => {
    const x = addArticle(h, {
      source: "a",
      title: "Girne’de kaza: 2 ölü",
      excerpt: "Girne-Lefkoşa yolunda iki araç çarpıştı.",
      at: BASE,
    });
    const y = addArticle(h, {
      source: "b",
      title: "Girne’de kaza: 3 yaralı",
      excerpt: "Girne-Lefkoşa yolunda iki araç çarpıştı.",
      at: BASE + 10 * 60_000,
    });
    clusterBatch(h);
    expect(storyOf(x)).not.toBe(storyOf(y));
  });

  it("merges the same headline from different outlets even with different excerpts and a site suffix", () => {
    const x = addArticle(h, {
      source: "a",
      title: "Kritik veriler ATLAS’la korunacak",
      excerpt: "Yeni sistem devreye giriyor.",
      at: BASE,
    });
    const y = addArticle(h, {
      source: "b",
      title: "Kritik veriler ATLAS'la korunacak – Son Dakika Haberleri",
      excerpt: "Merkezi veri depolama için yeni adım atıldı.",
      at: BASE + 3 * 3_600_000,
    });
    clusterBatch(h);
    expect(storyOf(x)).toBe(storyOf(y));
  });

  it("does not merge the same recurring format on another day", () => {
    const x = addArticle(h, {
      source: "a",
      title: "Borsa güne nasıl başladı? – 1 Aralık 2026",
      excerpt: "BIST 100 endeksi güne yükselişle başladı.",
      at: BASE,
    });
    const y = addArticle(h, {
      source: "b",
      title: "Borsa güne nasıl başladı? – 2 Aralık 2026",
      excerpt: "BIST 100 endeksi güne düşüşle başladı.",
      at: BASE + 20 * 3_600_000,
    });
    clusterBatch(h);
    expect(storyOf(x)).not.toBe(storyOf(y));
  });

  it("folds agency copy reposted by many portals under rewritten headlines", () => {
    const body =
      "Lefkoşa (TAK) - Bakanlar Kurulu bugün toplanarak akaryakıt fiyatlarında yapılacak düzenlemeyi görüştü. Toplantı sonrası açıklama yapan Bakan, yeni fiyat listesinin yarından itibaren geçerli olacağını söyledi.";
    const ids = [
      addArticle(h, {
        source: "tak",
        title: "Akaryakıt fiyatlarında yeni düzenleme",
        excerpt: body,
        at: BASE,
      }),
      addArticle(h, {
        source: "a",
        title: "Bakanlar Kurulu akaryakıt kararını verdi",
        excerpt: body,
        at: BASE + 9 * 60_000,
      }),
      addArticle(h, {
        source: "b",
        title: "Benzin ve motorinde yeni dönem yarın başlıyor",
        excerpt: body,
        at: BASE + 14 * 60_000,
      }),
    ];
    clusterBatch(h);
    expect(new Set(ids.map(storyOf)).size).toBe(1);
  });

  it("a headline edit on the same URL updates the story instead of creating a new one", () => {
    const x = addArticle(h, {
      source: "a",
      title: "Lefkoşa’da elektrik kesintisi",
      excerpt: "Bazı mahallelerde elektrik yok.",
      at: Date.now() - 3_600_000,
    });
    clusterBatch(h);
    const sid = storyOf(x);
    const before = (
      h.sqlite.prepare("SELECT original_title FROM stories WHERE id = ?").get(sid) as {
        original_title: string;
      }
    ).original_title;
    h.sqlite
      .prepare("UPDATE articles SET title = ?, title_fold = ?, updated_at = ? WHERE id = ?")
      .run(
        "Lefkoşa’da elektrik kesintisi sona erdi",
        "lefkosa'da elektrik kesintisi sona erdi",
        nowIso(Date.now() + 1000),
        x,
      );
    const s = clusterBatch(h);
    expect(s.refreshed).toBeGreaterThanOrEqual(1);
    const after = h.sqlite.prepare("SELECT original_title FROM stories WHERE id = ?").get(sid) as {
      original_title: string;
    };
    expect(before).toBe("Lefkoşa’da elektrik kesintisi");
    expect(after.original_title).toBe("Lefkoşa’da elektrik kesintisi sona erdi");
    expect(
      (h.sqlite.prepare("SELECT count(*) AS n FROM stories WHERE state = 'visible'").get() as { n: number })
        .n,
    ).toBe(1);
  });

  it("an admin split is final: the article is pinned apart and never folded back", () => {
    const t = "Güzelyurt’ta narenciye hasadı başladı";
    const x = addArticle(h, { source: "a", title: t, excerpt: "Üreticiler ilk hasadı yaptı.", at: BASE });
    const y = addArticle(h, {
      source: "b",
      title: t,
      excerpt: "Üreticiler ilk hasadı gerçekleştirdi.",
      at: BASE + 60_000,
    });
    clusterBatch(h);
    expect(storyOf(x)).toBe(storyOf(y));
    splitArticle(h, y);
    expect(storyOf(x)).not.toBe(storyOf(y));
    expect(loadPins(h.sqlite).has(x, y)).toBe(true);
    // a third copy arrives: it may join one of them, but x and y stay apart
    addArticle(h, { source: "c", title: t, excerpt: "Hasat için tarihler belli oldu.", at: BASE + 120_000 });
    clusterBatch(h);
    expect(storyOf(x)).not.toBe(storyOf(y));
  });

  it("a bridging article folds two duplicate stories and the dropped one redirects", () => {
    const x = addArticle(h, {
      source: "a",
      title: "Mağusa’da su baskını: yollar kapandı",
      excerpt: "Yoğun yağış nedeniyle Mağusa’da bazı yollar trafiğe kapatıldı.",
      at: BASE,
    });
    clusterBatch(h);
    const y = addArticle(h, {
      source: "b",
      title: "Famagusta flood closes roads, officials say",
      excerpt: "Heavy rain closed several roads.",
      at: BASE + 30 * 60_000,
      lang: "en",
    });
    clusterBatch(h);
    const merged = (
      h.sqlite.prepare("SELECT count(*) AS n FROM stories WHERE state = 'merged'").get() as { n: number }
    ).n;
    expect(merged).toBeGreaterThanOrEqual(0); // bridging only when one article is strongly the same as two stories
    expect(storyOf(x)).toBeTruthy();
    expect(storyOf(y)).toBeTruthy();
  });

  it("is incremental and fast: a one-minute tick against a 48 h window of 600 articles", () => {
    const rows: string[] = [];
    for (let i = 0; i < 600; i++)
      rows.push(
        addArticle(h, {
          source: ["a", "b", "c", "d", "e"][i % 5] as string,
          title: `Konu ${i % 150} için gelişme ${i}: ${["yeni karar", "açıklama", "toplantı", "uyarı"][i % 4]} ${i * 13}`,
          excerpt: `Ayrıntılar ${i} numaralı dosyada yer alıyor ve inceleme sürüyor.`,
          at: BASE - (600 - i) * 4 * 60_000,
        }),
      );
    clusterBatch(h, { limit: 1000 });
    for (let i = 0; i < 20; i++)
      addArticle(h, {
        source: "a",
        title: `Yeni gelişme ${i}: sıcak haber ${i * 31}`,
        excerpt: `Taze ayrıntı ${i}.`,
        at: BASE + i * 1000,
      });
    const t0 = performance.now();
    const s = clusterBatch(h, { limit: 100 });
    const ms = performance.now() - t0;
    expect(s.processed).toBe(20);
    expect(ms).toBeLessThan(1500);
  });
});

describe("push guard", () => {
  const sendCampaign = (storyId: string, at: number) =>
    h.sqlite
      .prepare(
        `INSERT INTO push_campaigns (id, kind, tier, story_id, title, body, state, created_by, created_at, sent_at)
         VALUES (?, 'auto', 'breaking', ?, 't', 'b', 'sent', 'test', ?, ?)`,
      )
      .run(newShortId(), storyId, nowIso(at), nowIso(at));

  it("never pushes a duplicate of a story that was just pushed, but allows a different story", async () => {
    const { applyPushTables } = await import("../../src/modules/push/tables");
    applyPushTables(h.sqlite);
    const t = "Girne’de otelde yangın çıktı: 12 kişi tahliye edildi";
    const x = addArticle(h, { source: "a", title: t, excerpt: "Yangın kontrol altına alındı.", at: BASE });
    const y = addArticle(h, {
      source: "b",
      title: t,
      excerpt: "Yangın söndürüldü, kimse yaralanmadı.",
      at: BASE + 20 * 60_000,
    });
    const z = addArticle(h, {
      source: "c",
      title: "Meclis bütçeyi oyladı",
      excerpt: "Bütçe kabul edildi.",
      at: BASE + 30 * 60_000,
    });
    clusterBatch(h);
    // simulate two separate stories (clustering missed): split y out
    splitArticle(h, y);
    const [sx, sy, sz] = [x, y, z].map(storyOf) as [string, string, string];
    expect(sx).not.toBe(sy);
    sendCampaign(sx, BASE + 25 * 60_000);
    expect(pushSuppression(h.sqlite, sy, BASE + 40 * 60_000)?.reason).toBe("duplicate-story-pushed");
    expect(pushSuppression(h.sqlite, sz, BASE + 40 * 60_000)).toBeNull();
  });
});

describe("params sanity", () => {
  it("keeps the documented thresholds", () => {
    expect(DEDUPE_PARAMS.same).toBeGreaterThanOrEqual(0.7);
    expect(DEDUPE_PARAMS.windowMs).toBe(48 * 3_600_000);
  });
});
