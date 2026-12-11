import { describe, expect, it } from "vitest";
import { legalDescription } from "../../src/features/legal/description";

describe("legalDescription", () => {
  it("skips template placeholders and table text, cuts on a word", () => {
    const html = `<p>{{APP_NAME}} · Son güncelleme: {{EFFECTIVE_DATE}} Alan Bilgi tablosu burada ama yer tutucu içerir</p>
      <p>${"Ada, Kıbrıs haberlerini derleyen bir hizmettir ve her haberde orijinal kaynağa bağlantı verir. ".repeat(3)}</p>`;
    const d = legalDescription(html, "Künye");
    expect(d).not.toContain("{{");
    expect(d.length).toBeLessThanOrEqual(156);
    expect(d.endsWith("…")).toBe(true);
    expect(d.startsWith("Ada, Kıbrıs")).toBe(true);
  });
  it("falls back to the title", () => {
    expect(legalDescription("<p>{{X}} kısa</p>", "Künye")).toBe("Künye");
  });
});
