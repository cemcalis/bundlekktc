import { describe, expect, it } from "vitest";
import {
  buildExcerpt,
  decodeEntities,
  displayExcerpt,
  htmlToText,
  truncateWords,
} from "../../src/lib/html-text";

describe("html-text", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("T&uuml;rk &amp; &#350;i&#x15F;li &#8230; &bogus; &#0; &#xD800;")).toBe(
      "T&uuml;rk & Şişli … &bogus;  ",
    );
    expect(decodeEntities("&nbsp;&quot;a&quot;&apos;")).toBe(' "a"\'');
  });
  it("strips tags, scripts, comments and collapses whitespace", () => {
    expect(
      htmlToText("<p>Merhaba <b>dünya</b></p><script>alert(1)</script><!-- x --><p>ikinci\n\n  satır</p>"),
    ).toBe("Merhaba dünya ikinci satır");
    expect(htmlToText("a<br>b")).toBe("a b");
  });
  it("handles double-encoded markup", () => {
    expect(htmlToText("&lt;p&gt;Hello &amp;amp; bye&lt;/p&gt;")).toBe("Hello & bye");
  });
  it("removes 'appeared first on' and 'devamı' suffixes and tracking urls", () => {
    expect(
      htmlToText("<p>Haber metni burada.</p><p>The post Başlık appeared first on Kıbrıs Postası.</p>"),
    ).toBe("Haber metni burada.");
    expect(htmlToText("Özet cümlesi. Devamı »")).toBe("Özet cümlesi.");
    expect(htmlToText("Özet cümlesi […]")).toBe("Özet cümlesi");
    expect(htmlToText("bak https://x.com/a?utm_source=rss&utm_medium=x güzel")).toBe("bak güzel");
  });
  it("truncates at a word boundary with ellipsis, within max", () => {
    const t = truncateWords("Kuzey Kıbrıs'ta bugün hava parçalı bulutlu olacak", 25);
    expect(t.length).toBeLessThanOrEqual(25);
    expect(t.endsWith("…")).toBe(true);
    expect(t).toBe("Kuzey Kıbrıs'ta bugün…");
    expect(truncateWords("kısa", 10)).toBe("kısa");
    expect(truncateWords("x".repeat(50), 10)).toBe(`${"x".repeat(9)}…`);
  });
  it("buildExcerpt caps at 300 stored, 180 displayed, honors max-snippet", () => {
    const long = `<p>${"kelime ".repeat(100)}</p>`;
    const ex = buildExcerpt(long);
    expect(ex.length).toBeLessThanOrEqual(300);
    expect(ex.length).toBeGreaterThan(250);
    expect(displayExcerpt(ex).length).toBeLessThanOrEqual(180);
    expect(buildExcerpt(long, { maxSnippet: 60 }).length).toBeLessThanOrEqual(60);
    expect(buildExcerpt(long, { maxSnippet: 0 })).toBe("");
    expect(buildExcerpt(long, { maxSnippet: 1000 }).length).toBeLessThanOrEqual(300);
    expect(buildExcerpt("<p>Başlık</p>", { title: "başlık!" })).toBe("");
    expect(buildExcerpt(null)).toBe("");
  });
});
