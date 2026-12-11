import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { nearDuplicateFeatures } from "../../src/modules/dedupe/collapse";
import {
  countFactsOf,
  countUnitConflict,
  eventClasses,
  hasMarketWord,
  lotteryGame,
  marketSlot,
} from "../../src/modules/dedupe/events";
import { loadFixtureVectors, loadPairs } from "../../src/modules/dedupe/pairs";
import { type Item, loadStoryItems, metricsAt, oofProbs, probOf } from "../../src/modules/dedupe/story-eval";
import { STORY_PARAMS, STORY_WEIGHTS } from "../../src/modules/dedupe/story-model";

const F = resolve(__dirname, "../fixtures/dedupe");
const { own, art } = loadStoryItems({
  fixtureDir: F,
  pairs: loadPairs(`${F}/pairs.jsonl`),
  articleVectors: loadFixtureVectors(`${F}/vectors.json`) ?? new Map(),
});
const find = (needle: RegExp): Item[] => own.filter((i) => needle.test(`${i.p.a.title} || ${i.p.b.title}`));

describe("story-level merge model on the hand-labelled story pairs", () => {
  it("has the labelled set (>= 80 pairs read by hand, s / d / n)", () => {
    expect(own.length).toBeGreaterThanOrEqual(300);
    for (const l of ["s", "d", "n"]) expect(own.filter((i) => i.p.label === l).length).toBeGreaterThan(40);
  });

  it("out-of-fold: merge precision >= 0.98 at the merge threshold, recall(s) >= 0.6", () => {
    const oof = oofProbs(own, art, 5);
    const m = metricsAt(own, (it) => oof.get(it.p.n) ?? 0, STORY_PARAMS.merge);
    // false merge = a pair labelled "different"; "development" pairs are the same story on a timeline
    expect(m.fm).toBeLessThanOrEqual(2);
    expect(m.precision).toBeGreaterThanOrEqual(0.98);
    expect(m.recallS).toBeGreaterThanOrEqual(0.6);
  }, 120_000);

  it("shipped weights: no labelled 'different' pair is merged (in-sample)", () => {
    const m = metricsAt(own, (it) => probOf(it, STORY_WEIGHTS), STORY_PARAMS.merge);
    expect(m.fm).toBe(0);
    expect(m.recallS).toBeGreaterThanOrEqual(0.6);
  });

  it("the same event worded differently merges (cosine + entities, no shared headline)", () => {
    const it = find(/Çiğ köfteciler birbirine girdi! 7 yaralı!/)[0] as Item;
    expect(it.veto).toBeNull();
    expect(probOf(it, STORY_WEIGHTS)).toBeGreaterThan(STORY_PARAMS.merge);
  });

  it("vetoes: day-open vs day-end market items, the day's 18 vs 19 provinces, other province of a recurring format", () => {
    expect(find(/Borsa güne yükselişle başladı \|\| Borsa günü yükselişle tamamladı/)[0]?.veto).toBe(
      "session-slot",
    );
    expect(find(/18 il için sarı kod! .* \|\| 19 il için/)[0]?.veto).toMatch(/series/);
    expect(find(/Ankara okullar tatil mi, 3 Aralık .* \|\| Çankırı okullar tatil mi/)[0]?.veto).toBe(
      "series-slot",
    );
  });

  it("hard negatives never merge: every labelled n pair is either vetoed or below the threshold", () => {
    for (const it of own.filter((i) => i.p.label === "n"))
      expect(it.veto !== null || probOf(it, STORY_WEIGHTS) < STORY_PARAMS.merge).toBe(true);
  });

  it("market-session slots are read from the headline", () => {
    expect(marketSlot("Borsa günü yükselişle tamamladı")).toBe("close");
    expect(marketSlot("BIST 100 endeksi 10.984,82 puandan başladı")).toBe("open");
    expect(marketSlot("Altın güne nasıl başladı?")).toBe("open");
    expect(marketSlot("Piyasalarda gün sonu")).toBe("close");
    expect(marketSlot("BIST 100, 76 hissenin gerilemesiyle 11.107,58 puandan kapandı")).toBe("close");
    expect(marketSlot("Açılış töreni gün sonunda tamamlandı")).toBeNull();
  });

  it("the cheap lead-pair collapse never fires on a labelled different pair", () => {
    for (const it of own.filter((i) => i.p.label === "n"))
      expect(nearDuplicateFeatures(it.f.lf).dup).toBe(false);
  });

  it("principled rules: day-end items, lottery draws, winners are no crash, detained -> arrested is one operation", () => {
    // "Aralık ayının ilk rakamları" names no slot, but it is a market item and 24 h from the Monday week-open report
    expect(hasMarketWord("Döviz piyasasında Aralık ayının ilk rakamları")).toBe(true);
    expect(lotteryGame("Sayısal Loto sonuçları 30 Kasım")).toBe("sayisal");
    expect(lotteryGame("ÇILGIN SAYISAL LOTO SONUÇ EKRANI")).toBe("cilgin-sayisal");
    expect(eventClasses("Kazanan sayılar ve sorgu ekranı").has("crash")).toBe(false);
    expect(eventClasses("Kazada 2 kişi öldü").has("crash")).toBe(true);
    expect(
      countUnitConflict(
        countFactsOf("3 ilde operasyonda 8 kişi gözaltına alındı"),
        countFactsOf("operasyon, 3 tutuklama"),
      ),
    ).toBe(false);
    expect(countUnitConflict(countFactsOf("2 ölü"), countFactsOf("3 yaralı"))).toBe(true);
  });

  it("same-session market items and the same province's school-closure items are one item (no slot veto), other sessions / lottery draws stay apart", () => {
    expect(
      find(/Borsa güne yükselişle başladı \|\| BIST 100 endeksi 10.984,82 puandan başladı/)[0]?.veto,
    ).toBeNull();
    expect(
      find(/Ankara'da yarın okullar tatil mi\? .* \|\| Ankara okullar tatil mi, 3 Aralık/)[0]?.veto,
    ).toBeNull();
    expect(find(/Sayısal Loto sonuçları 30 Kasım .* \|\| ÇILGIN SAYISAL LOTO/)[0]?.veto).toMatch(
      /series|event-class/,
    );
    expect(find(/Ankara okullar tatil mi, 3 Aralık .* \|\| Çankırı okullar tatil mi/)[0]?.veto).toBe(
      "series-slot",
    );
  });
});
