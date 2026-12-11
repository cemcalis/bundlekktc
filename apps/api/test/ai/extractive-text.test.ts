import { describe, expect, it } from "vitest";
import { attributed, completeSentences, extractiveStory } from "../../src/modules/ai/extractive";
import type { AiInputItem } from "../../src/modules/ai/types";

const item = (over: Partial<AiInputItem>): AiInputItem => ({
  articleId: "a",
  shortId: "s1",
  sourceId: "haberler",
  sourceName: "Haberler.com",
  title: "Başlık",
  excerpt: "",
  publishedAt: "2026-12-01T00:00:00Z",
  ...over,
});

describe("extractive teasers", () => {
  it("attribution trails the sentence instead of opening every teaser the same way", () => {
    expect(attributed("İzmir'de çatı yangını söndürüldü.", "Haberler.com")).toBe(
      "İzmir'de çatı yangını söndürüldü, Haberler.com haberine göre.",
    );
    // a sentence that already names a source or carries an attribution verb is left alone
    expect(attributed("Bakan açıklama yaptı ve fiyatların düşeceğini bildirdi.", "Sözcü")).toBe(
      "Bakan açıklama yaptı ve fiyatların düşeceğini bildirdi.",
    );
  });
  it("never ends in the middle of a word: a feed-truncated fragment is dropped", () => {
    const cut =
      "Hazine ve Maliye Bakanı Londra'da yatırımcılarla bir araya geldi ve yol haritasını anlattı. Yıl sonuna kadar tamamlanması planlanan kanun değişikliğiyle cezaların artırılması ve fo";
    const s = completeSentences(cut);
    expect(s).toEqual([
      "Hazine ve Maliye Bakanı Londra'da yatırımcılarla bir araya geldi ve yol haritasını anlattı.",
    ]);
  });
  it("a single cut sentence is shortened to a whole word with an ellipsis", () => {
    const one =
      "İstanbul'da kendilerini doktor, avukat ve savcı olarak tanıtarak yaşlı vatandaşları telefonla arayıp dolandırdığı öne sürülen ve aralarında bir de eski bankacının bulunduğu 5 şüpheli polis ekiplerince yakalan";
    const [s] = completeSentences(one);
    expect(s?.endsWith("…")).toBe(true);
    expect(s).not.toMatch(/yakalan…$/u);
  });
  it("the story summary uses the trailing attribution", () => {
    const g = extractiveStory(
      [
        item({
          title: "Çatı yangını",
          excerpt:
            "İzmir'in Bornova ilçesinde bir binanın çatı katında çıkan yangın itfaiye ekipleri tarafından söndürüldü.",
        }),
      ],
      "s1",
      false,
    );
    expect(g.summary.startsWith("Haberler.com")).toBe(false);
    expect(g.summary).toMatch(/söndürüldü, Haberler\.com haberine göre\.$/u);
  });
});
