import { describe, expect, it } from "vitest";
import { graphicStats, heroRejectReason, looksGraphic, stripQuery } from "../../src/modules/images/quality";

const solid = (w: number, h: number, rgb: [number, number, number], a = 255) => {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([...rgb, a], i * 4);
  return d;
};
/** pseudo-photo: smooth noisy gradient with many colours */
const photo = (w: number, h: number) => {
  const d = new Uint8Array(w * h * 4);
  let seed = 7;
  for (let i = 0; i < w * h; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const x = i % w;
    const y = Math.floor(i / w);
    d.set(
      [
        (x * 2 + (seed % 40)) % 220,
        (y * 2 + ((seed >> 8) % 40)) % 200,
        (x + y + ((seed >> 16) % 50)) % 180,
        255,
      ],
      i * 4,
    );
  }
  return d;
};

describe("graphic detection", () => {
  it("flags a mostly-white page (crest on white)", () => {
    const d = solid(100, 100, [255, 255, 255]);
    for (let i = 0; i < 1500; i++) d.set([20, 90, 40, 255], i * 4); // 15% ink
    expect(looksGraphic(graphicStats(d, 100, 100))).toBe(true);
  });
  it("flags a transparent PNG logo (alpha counts as white)", () => {
    expect(looksGraphic(graphicStats(solid(100, 100, [0, 0, 0], 0), 100, 100))).toBe(true);
  });
  it("flags artwork on one flat dark colour", () => {
    const d = solid(100, 100, [12, 30, 60]);
    for (let i = 0; i < 2000; i++) d.set([240, 180, 20, 255], i * 4);
    expect(looksGraphic(graphicStats(d, 100, 100))).toBe(true);
  });
  it("keeps a photograph", () => {
    expect(looksGraphic(graphicStats(photo(100, 100), 100, 100))).toBe(false);
  });
});

describe("heroRejectReason", () => {
  const none = new Set<string>();
  const ok = {
    original_url: "https://x.example/2026/12/foto.jpg",
    width: 1280,
    height: 720,
    thumbhash: null,
  };
  it("accepts a normal landscape photo and unknown dimensions", () => {
    expect(heroRejectReason(ok, none)).toBeNull();
    expect(heroRejectReason({ ...ok, width: null, height: null }, none)).toBeNull();
  });
  it("rejects logo-ish URLs, tiny, extreme-aspect and generic images", () => {
    expect(heroRejectReason({ ...ok, original_url: "https://x.example/upload/kurum-amblem.png" }, none)).toBe(
      "url-word",
    );
    expect(
      heroRejectReason({ ...ok, original_url: "https://x.example/crop/adsiz-tasarim-1.jpg" }, none),
    ).toBe("url-word");
    expect(heroRejectReason({ ...ok, width: 300, height: 300 }, none)).toBe("small");
    expect(heroRejectReason({ ...ok, width: 1600, height: 300 }, none)).toBe("aspect");
    expect(heroRejectReason(ok, new Set([stripQuery(`${ok.original_url}?w=1`)]))).toBe("generic");
  });
  it("does not trip on words that merely contain a bad token", () => {
    expect(
      heroRejectReason({ ...ok, original_url: "https://x.example/armağan-töreni-foto.jpg" }, none),
    ).toBeNull();
    expect(
      heroRejectReason({ ...ok, original_url: "https://x.example/blogger-iconic-moment.jpg" }, none),
    ).toBeNull();
  });
});
