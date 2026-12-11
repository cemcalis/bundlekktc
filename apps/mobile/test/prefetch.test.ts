import type { StoryCard } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { prefetchPlan } from "../src/features/feed/prefetch-plan";

const card = (n: number, withImage = true) =>
  ({
    id: `id${n}`,
    slug: `s${n}`,
    shortId: `sh${n}`,
    image: withImage ? { src: `/v1/img/${n}/640.webp` } : null,
  }) as unknown as StoryCard;

describe("prefetchPlan", () => {
  it("takes the first stories and images, skipping cards without a photo", () => {
    const list = [card(1), card(2, false), card(3), card(4), card(5), card(6), card(7), card(8)];
    const p = prefetchPlan(list);
    expect(p.storyRefs).toEqual(["s1-sh1", "s2-sh2"]);
    expect(p.imageUrls).toHaveLength(5);
    expect(p.imageUrls[1]).toBe("/v1/img/3/640.webp");
  });
  it("is empty for an empty feed", () => {
    expect(prefetchPlan([])).toEqual({ storyRefs: [], imageUrls: [] });
  });
});
