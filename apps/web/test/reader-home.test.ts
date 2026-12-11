import { describe, expect, it } from "vitest";
import { buildTopicTabs, resolveHomeTab, TAB_ALL, TAB_FEATURED } from "../src/features/home/home-tabs";
import { labelFor } from "../src/features/home/labels";
import {
  arrowDir,
  collectList,
  indexIn,
  isStoryPath,
  neighbours,
  parse,
  positionText,
  serialize,
  storyKey,
  swipeDir,
  windowAround,
} from "../src/features/story/reading-list";

const L = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ path: `/haber/s${i}-id${i}`, title: ` Baslik  ${i} ` }));

describe("reading list", () => {
  it("recognises story paths with and without a locale prefix", () => {
    expect(isStoryPath("/haber/a-b1")).toBe(true);
    expect(isStoryPath("/en/haber/a-b1/")).toBe(true);
    expect(isStoryPath("/spor/a-b1")).toBe(false);
    expect(isStoryPath("/haber/a/b")).toBe(false);
    expect(storyKey("/en/haber/a-b1")).toBe("a-b1");
  });
  it("collects in order, de-duplicates and cleans titles", () => {
    const out = collectList([
      ...L(3),
      { path: "/haber/s1-id1", title: "again" },
      { path: "/rehber", title: "x" },
    ]);
    expect(out.map((x) => x.path)).toEqual(["/haber/s0-id0", "/haber/s1-id1", "/haber/s2-id2"]);
    expect(out[0]?.title).toBe("Baslik 0");
    expect(collectList([{ path: "/en/haber/x-1", title: "t" }])[0]?.path).toBe("/haber/x-1");
  });
  it("finds the current story and its neighbours (locale-insensitive)", () => {
    const list = collectList(L(5));
    expect(indexIn(list, "/en/haber/s2-id2")).toBe(2);
    expect(indexIn(list, "/haber/zzz-1")).toBe(-1);
    expect(neighbours(list, 0).prev).toBeNull();
    expect(neighbours(list, 4).next).toBeNull();
    expect(neighbours(list, 2).next?.path).toBe("/haber/s3-id3");
    expect(positionText(2, 5)).toBe("3 / 5");
    expect(positionText(0, 1)).toBeNull();
    expect(positionText(-1, 5)).toBeNull();
  });
  it("windows long lists around the clicked story", () => {
    const list = collectList(
      Array.from({ length: 200 }, (_, i) => ({ path: `/haber/s${i}-i${i}`, title: "t" })),
    );
    const w = windowAround(list, "/haber/s150-i150", 40);
    expect(w).toHaveLength(40);
    expect(indexIn(w, "/haber/s150-i150")).toBeGreaterThanOrEqual(0);
    expect(windowAround(list, "/haber/s0-i0", 40)[0]?.path).toBe("/haber/s0-i0");
  });
  it("round-trips through storage and rejects stale or broken data", () => {
    const list = collectList(L(3));
    expect(parse(serialize(list, 1000), 2000)).toEqual(list);
    expect(parse(serialize(list, 0), 7 * 3_600_000)).toEqual([]);
    expect(parse("{not json", 1)).toEqual([]);
    expect(parse(null, 1)).toEqual([]);
    expect(
      parse(JSON.stringify({ at: 1, items: [{ path: "javascript:alert(1)", title: "x" }, 5] }), 2),
    ).toEqual([]);
  });
  it("maps keys and swipes, mirrored for right-to-left", () => {
    expect(arrowDir("ArrowLeft", false)).toBe("prev");
    expect(arrowDir("ArrowRight", false)).toBe("next");
    expect(arrowDir("ArrowLeft", true)).toBe("next");
    expect(arrowDir("a", false)).toBeNull();
    expect(swipeDir(100, 10, false, false)).toBe("prev");
    expect(swipeDir(-100, 10, false, false)).toBe("next");
    expect(swipeDir(-100, 10, true, false)).toBe("prev");
    expect(swipeDir(60, 0, false, false)).toBeNull();
    expect(swipeDir(100, 80, false, false)).toBeNull();
    expect(swipeDir(200, 0, false, true)).toBeNull();
  });
});

describe("home tab state (web)", () => {
  it("orders highlights, all, followed topics and drops duplicates", () => {
    const tabs = buildTopicTabs([
      { slug: "girne", name: "Girne" },
      { slug: "girne", name: "Girne" },
      { slug: "spor", name: "Spor" },
    ]);
    expect(tabs.map((t) => t.value)).toEqual([TAB_FEATURED, TAB_ALL, "topic:girne", "topic:spor"]);
  });
  it("restores only tabs that still exist", () => {
    const tabs = buildTopicTabs([{ slug: "girne", name: "Girne" }]);
    expect(resolveHomeTab("topic:girne", tabs)).toBe("topic:girne");
    expect(resolveHomeTab("topic:x", tabs)).toBe(TAB_FEATURED);
    expect(resolveHomeTab("sana-ozel", tabs)).toBe("sana-ozel");
    expect(resolveHomeTab(null, tabs)).toBe(TAB_FEATURED);
  });
});

describe("label rules (web)", () => {
  const card = (o: Record<string, unknown> = {}) =>
    ({ shortId: "AAAAAA", reason: null, flags: { breaking: false, featured: false }, ...o }) as never;
  it("only from real signals", () => {
    expect(labelFor(card(), new Set(["AAAAAA"]))).toBe("mostRead");
    expect(labelFor(card({ reason: { kind: "follow-topic", label: "", ref: null } }), new Set())).toBe(
      "forYou",
    );
    expect(labelFor(card({ reason: { kind: "popular", label: "", ref: null } }), new Set())).toBeNull();
    expect(labelFor(card({ flags: { breaking: false, featured: true } }), new Set())).toBe("featured");
    expect(labelFor(card({ flags: { breaking: true, featured: true } }), new Set(["AAAAAA"]))).toBeNull();
    expect(labelFor(card(), new Set())).toBeNull();
  });
});
