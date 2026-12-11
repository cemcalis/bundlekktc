import { beforeAll, describe, expect, it } from "vitest";
import { buildMetadata, parseRobots } from "@/lib/seo/metadata";
import { absoluteUrl, canonicalFor, pathOf } from "@/lib/seo/site";

beforeAll(() => {
  process.env.ADA_PUBLIC_URL = "https://ada.test";
});

describe("site urls", () => {
  it("builds locale-aware absolute urls (tr unprefixed)", () => {
    expect(absoluteUrl("/gundem", "tr")).toBe("https://ada.test/gundem");
    expect(absoluteUrl("/gundem", "en")).toBe("https://ada.test/en/gundem");
    expect(absoluteUrl("/", "en")).toBe("https://ada.test/en");
  });
  it("adds ?page=n only beyond page 1", () => {
    expect(canonicalFor("/gundem", "tr", 1)).toBe("https://ada.test/gundem");
    expect(canonicalFor("/gundem", "tr", 3)).toBe("https://ada.test/gundem?page=3");
  });
  it("reduces API urls to paths", () => {
    expect(pathOf("http://localhost:5872/haber/x-abc12345")).toBe("/haber/x-abc12345");
    expect(pathOf("/ekonomi")).toBe("/ekonomi");
  });
});

describe("parseRobots", () => {
  it("maps the API string", () => {
    expect(parseRobots("index,follow,max-image-preview:large,max-snippet:-1")).toMatchObject({
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    });
    expect(parseRobots("noindex,follow")).toMatchObject({ index: false, follow: true });
  });
});

describe("buildMetadata", () => {
  const seo = {
    title: "Başlık | Ada",
    description: "Kısa.",
    robots: "index,follow,max-image-preview:large,max-snippet:-1",
    hreflang: [{ lang: "tr", href: "http://x/haber/a-12345678" }],
  };
  it("emits canonical, robots, OG/Twitter and a 140+ char description", () => {
    const m = buildMetadata({
      seo,
      path: "/haber/a-12345678",
      locale: "tr",
      type: "article",
      og: { kind: "story", id: "12345678" },
      descriptionFillers: [
        "Ada, Kuzey Kıbrıs haberlerini yerel kaynaklardan derler ve özetler.",
        "Orijinal habere tek dokunuşla ulaşın ve aynı gelişmeyi anlatan diğer kaynakların başlıklarını yan yana karşılaştırın.",
      ],
    });
    expect(m.alternates?.canonical).toBe("https://ada.test/haber/a-12345678");
    expect(m.alternates?.languages?.["x-default"]).toBe("https://ada.test/haber/a-12345678");
    expect((m.description ?? "").length).toBeGreaterThanOrEqual(140);
    expect(m.openGraph?.images).toEqual([
      expect.objectContaining({ url: "https://ada.test/api/og/story/12345678.png", width: 1200 }),
    ]);
    expect((m.twitter as { card: string }).card).toBe("summary_large_image");
    expect(m.robots).toMatchObject({ index: true, "max-image-preview": "large" });
  });
  it("forces noindex and drops hreflang when asked", () => {
    const m = buildMetadata({ seo, path: "/arama", locale: "tr", noindex: true });
    expect(m.robots).toMatchObject({ index: false, follow: true });
    expect(m.alternates?.languages).toBeUndefined();
  });
  it("deep hub pages get a self canonical", () => {
    const m = buildMetadata({
      title: "Gündem",
      description: "x",
      path: "/gundem",
      locale: "en",
      page: 2,
      seo: null,
    });
    expect(m.alternates?.canonical).toBe("https://ada.test/en/gundem?page=2");
  });
});
