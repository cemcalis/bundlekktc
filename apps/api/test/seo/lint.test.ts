import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  checkHreflang,
  checkSitemapEntries,
  lintPage,
  parseSitemapXml,
} from "../../../../scripts/seo-lint.mjs";

const fx = (n: string) => readFileSync(new URL(`../fixtures/seo/${n}`, import.meta.url), "utf8");
const URL_OK = "https://ada.example/gundem/elektrik-kesintisi-sona-erdi-abcd1234";
const codes = (r: { issues: Array<{ code: string }> }) => r.issues.map((i) => i.code);

describe("seo-lint", () => {
  it("passes a good page without errors", () => {
    const r = lintPage(fx("good-article.html"), URL_OK, { expectIndex: true });
    expect(r.issues.filter((i: { level: string }) => i.level === "error")).toEqual([]);
    expect(r.internal).toContain("https://ada.example/gundem");
  });
  it("flags every defect on the bad page", () => {
    const c = codes(lintPage(fx("bad-article.html"), URL_OK));
    for (const x of [
      "title-short",
      "description-missing",
      "h1-count",
      "canonical-relative",
      "jsonld-parse",
      "jsonld-required",
      "img-alt",
    ])
      expect(c).toContain(x);
  });
  it("detects noindex parity mismatch both ways", () => {
    expect(codes(lintPage(fx("good-article.html"), URL_OK, { expectIndex: false }))).toContain(
      "noindex-parity",
    );
    const noidx = fx("good-article.html").replace(
      "index,follow,max-image-preview:large,max-snippet:-1",
      "noindex,follow",
    );
    expect(codes(lintPage(noidx, URL_OK, { expectIndex: true }))).toContain("noindex-parity");
  });
  it("allows a noindex page to canonicalise elsewhere, but not an indexable one", () => {
    const other = fx("good-article.html").replace(
      /(rel="canonical" href=")[^"]+/,
      "$1https://ada.example/haber/s-ssss1234",
    );
    expect(codes(lintPage(other, URL_OK))).toContain("canonical-not-self");
    expect(
      codes(
        lintPage(
          other.replace("index,follow,max-image-preview:large,max-snippet:-1", "noindex,follow"),
          URL_OK,
        ),
      ),
    ).not.toContain("canonical-not-self");
  });
  it("checks hreflang reciprocity", () => {
    const tr = "https://ada.example/a";
    const en = "https://ada.example/en/a";
    const both = [
      { lang: "tr", href: tr },
      { lang: "en", href: en },
    ];
    expect(
      checkHreflang(
        new Map([
          [tr, both],
          [en, both],
        ]),
      ),
    ).toEqual([]);
    const broken = checkHreflang(
      new Map([
        [tr, both],
        [en, [{ lang: "en", href: en }]],
      ]),
    );
    expect(broken.map((i: { code: string }) => i.code)).toContain("hreflang-reciprocity");
  });
  it("validates sitemap entries", () => {
    const xml =
      "<urlset><url><loc>https://a.example/x?a=1&amp;b=2</loc><lastmod>2026-11-26T00:00:00Z</lastmod></url><url><loc>/rel</loc></url></urlset>";
    const p = parseSitemapXml(xml);
    expect(p.entries[0].loc).toBe("https://a.example/x?a=1&b=2");
    expect(checkSitemapEntries(p.entries).map((i: { code: string }) => i.code)).toEqual(["sitemap-relative"]);
    expect(
      checkSitemapEntries([{ loc: "https://a.example/n", lastmod: "" }], {
        noindexUrls: new Set(["https://a.example/n"]),
      })[0].code,
    ).toBe("sitemap-noindex");
  });
});
