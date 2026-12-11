import { describe, expect, it } from "vitest";
import {
  articleJsonLd,
  breadcrumbNode,
  itemListNode,
  serializeJsonLd,
  storyJsonLd,
  webSiteNode,
} from "@/lib/seo/jsonld";
import article from "../../../../packages/shared/test/fixtures/article-detail.json";
import story from "../../../../packages/shared/test/fixtures/story-detail.json";

const O = "https://ada.test";

describe("json-ld builders", () => {
  it("NewsArticle has Google's required/recommended properties", () => {
    const [n, bc] = articleJsonLd(article as never, "tr", "Gündem", "Ana sayfa", O);
    expect(n?.["@type"]).toBe("NewsArticle");
    for (const k of [
      "headline",
      "datePublished",
      "dateModified",
      "author",
      "publisher",
      "mainEntityOfPage",
      "inLanguage",
    ])
      expect(n).toHaveProperty(k);
    expect(String(n?.headline).length).toBeLessThanOrEqual(110);
    expect(bc?.["@type"]).toBe("BreadcrumbList");
  });
  it("Story page cites each source", () => {
    const [n] = storyJsonLd(story as never, "tr", "Gündem", undefined, O);
    expect((n as { citation: unknown[] }).citation.length).toBe(
      (story as { sources: unknown[] }).sources.length,
    );
  });
  it("NewsArticle links entities to our topic hubs and declares speakable parts", () => {
    const topics = [
      { slug: "girne", kind: "place", name: "Girne", path: "/konu/girne" },
      { slug: "kib-tek", kind: "org", name: "Kıb-Tek", path: "/konu/kib-tek" },
      { slug: "elektrik", kind: "theme", name: "Elektrik", path: "/konu/elektrik" },
    ];
    const [n] = storyJsonLd({ ...(story as object), topics } as never, "tr", "Gündem", undefined, O);
    const j = n as {
      about: Array<{ "@type": string; url: string }>;
      mentions: Array<{ "@type": string }>;
      speakable: { cssSelector: string[] };
    };
    expect(j.about.map((x) => x["@type"])).toEqual(["Place", "Organization"]);
    expect(j.about[0]?.url).toBe("https://ada.test/konu/girne");
    expect(j.mentions.map((x) => x["@type"])).toEqual(["Thing"]);
    expect(j.speakable.cssSelector).toContain("h1");
    const [a] = articleJsonLd(article as never, "tr", "Gündem", undefined, O);
    expect((a as { speakable: { cssSelector: string[] } }).speakable.cssSelector).toEqual(["h1"]);
  });
  it("WebSite carries a SearchAction with the placeholder", () => {
    const w = webSiteNode("tr", O) as { potentialAction: { target: { urlTemplate: string } } };
    expect(w.potentialAction.target.urlTemplate).toBe("https://ada.test/arama?q={search_term_string}");
  });
  it("BreadcrumbList positions start at 1 with absolute urls", () => {
    const b = breadcrumbNode(
      [
        { name: "A", path: "/" },
        { name: "B", path: "/b" },
      ],
      "en",
      O,
    ) as { itemListElement: { position: number; item: string }[] };
    expect(b.itemListElement.map((x) => x.position)).toEqual([1, 2]);
    expect(b.itemListElement[1]?.item).toBe("https://ada.test/en/b");
  });
  it("ItemList lists urls", () => {
    const l = itemListNode("Gündem", [{ name: "x", path: "/haber/x-12345678" }], "tr", O) as {
      numberOfItems: number;
    };
    expect(l.numberOfItems).toBe(1);
  });
  it("serialization can never close the script tag", () => {
    expect(serializeJsonLd({ a: "</script><b>" })).not.toContain("</script>");
  });
});
