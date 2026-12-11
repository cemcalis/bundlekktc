import type { StoryCard } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { buildHomeTabs, isTopicKey, resolveTab, topicKey, topicSlug } from "../src/features/feed/home-tabs";
import { labelFor } from "../src/features/feed/labels";
import {
  buildPagerList,
  clampIndex,
  inWindow,
  neighbours,
  positionLabel,
  stepIndex,
  windowIndices,
} from "../src/features/story/pager-math";

describe("pager math", () => {
  it("clamps and steps without wrapping", () => {
    expect(clampIndex(-3, 5)).toBe(0);
    expect(clampIndex(9, 5)).toBe(4);
    expect(clampIndex(2, 0)).toBe(0);
    expect(stepIndex(0, -1, 5)).toBeNull();
    expect(stepIndex(4, 1, 5)).toBeNull();
    expect(stepIndex(2, 1, 5)).toBe(3);
    expect(stepIndex(2, -1, 5)).toBe(1);
  });
  it("mounts the active page and one neighbour per side", () => {
    expect(windowIndices(0, 5)).toEqual([0, 1]);
    expect(windowIndices(2, 5)).toEqual([1, 2, 3]);
    expect(windowIndices(4, 5)).toEqual([3, 4]);
    expect(windowIndices(0, 1)).toEqual([0]);
    expect(inWindow(3, 2)).toBe(true);
    expect(inWindow(4, 2)).toBe(false);
  });
  it("builds the pager list around the opened story, capped", () => {
    const feed = Array.from({ length: 100 }, (_, i) => `s${i}`);
    const r = buildPagerList(feed, "s50", 40);
    expect(r.refs.length).toBe(40);
    expect(r.refs[r.index]).toBe("s50");
    expect(buildPagerList(feed, "s0", 40).index).toBe(0);
    expect(buildPagerList(feed, "zzz")).toEqual({ refs: ["zzz"], index: 0 });
    const tail = buildPagerList(feed, "s99", 40);
    expect(tail.refs.at(-1)).toBe("s99");
    expect(tail.refs[tail.index]).toBe("s99");
  });
  it("reports neighbours and the position label", () => {
    expect(neighbours(["a", "b", "c"], 0)).toEqual({ prev: null, next: "b" });
    expect(neighbours(["a", "b", "c"], 2)).toEqual({ prev: "b", next: null });
    expect(positionLabel(1, 3)).toBe("2 / 3");
    expect(positionLabel(0, 1)).toBeNull();
  });
});

describe("home tab state", () => {
  const cats = [
    { key: "gundem", label: "Gündem" },
    { key: "spor", label: "Spor" },
  ];
  const labels = { home: "Öne çıkanlar", all: "Tümü", foryou: "Sana özel" };
  it("orders highlights, all, for you, followed topics, categories", () => {
    const tabs = buildHomeTabs({
      labels,
      followedTopics: [{ slug: "girne", name: "Girne" }],
      categories: cats,
    });
    expect(tabs.map((t) => t.key)).toEqual(["home", "all", "foryou", "topic:girne", "gundem", "spor"]);
  });
  it("caps topic tabs and drops a category that duplicates a followed topic", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ slug: `t${i}`, name: `T${i}` }));
    const tabs = buildHomeTabs({ labels, followedTopics: many, categories: cats });
    expect(tabs.filter((t) => isTopicKey(t.key))).toHaveLength(6);
    const dup = buildHomeTabs({ labels, followedTopics: [{ slug: "spor", name: "Spor" }], categories: cats });
    expect(dup.map((t) => t.key)).toEqual(["home", "all", "foryou", "topic:spor", "gundem"]);
  });
  it("restores a saved tab only when it still exists", () => {
    const tabs = buildHomeTabs({
      labels,
      followedTopics: [{ slug: "girne", name: "Girne" }],
      categories: cats,
    });
    expect(resolveTab("topic:girne", tabs)).toBe("topic:girne");
    expect(resolveTab("topic:gone", tabs)).toBe("home");
    expect(resolveTab("spor", tabs)).toBe("spor");
    expect(resolveTab("myada", tabs)).toBe("myada");
    expect(resolveTab(null, tabs)).toBe("home");
    expect(resolveTab(42, tabs)).toBe("home");
  });
  it("round-trips topic keys", () => {
    expect(topicSlug(topicKey("lefkosa"))).toBe("lefkosa");
  });
});

const card = (over: Partial<StoryCard> & { flags?: Partial<StoryCard["flags"]> } = {}): StoryCard =>
  ({
    shortId: "AAAAAA",
    reason: null,
    ...over,
    flags: {
      breaking: false,
      featured: false,
      updated: false,
      sensitive: null,
      hasAiSummary: false,
      election: false,
      ...over.flags,
    },
  }) as StoryCard;

describe("label rules (real data only)", () => {
  const none = new Set<string>();
  it("labels most read only from the real list", () => {
    expect(labelFor(card(), new Set(["AAAAAA"]))).toBe("mostRead");
    expect(labelFor(card(), none)).toBeNull();
  });
  it("labels for you only for follow reasons, never for heat/popular/affinity guesses", () => {
    const r = (kind: string) => ({ kind, label: "x", ref: null }) as StoryCard["reason"];
    expect(labelFor(card({ reason: r("follow-topic") }), none)).toBe("forYou");
    expect(labelFor(card({ reason: r("follow-source") }), none)).toBe("forYou");
    expect(labelFor(card({ reason: r("popular") }), none)).toBeNull();
    expect(labelFor(card({ reason: r("affinity") }), none)).toBeNull();
  });
  it("labels featured from the editor flag and lets breaking speak for itself", () => {
    expect(labelFor(card({ flags: { featured: true } as never }), none)).toBe("featured");
    expect(
      labelFor(card({ flags: { featured: true, breaking: true } as never }), new Set(["AAAAAA"])),
    ).toBeNull();
  });
  it("prefers most read over for you over featured", () => {
    const c = card({
      reason: { kind: "follow-topic", label: "x", ref: null } as StoryCard["reason"],
      flags: { featured: true } as never,
    });
    expect(labelFor(c, new Set(["AAAAAA"]))).toBe("mostRead");
    expect(labelFor(c, none)).toBe("forYou");
  });
});
