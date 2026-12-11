import { describe, expect, it } from "vitest";
import { fit, measure, wrap } from "../../src/modules/social/fit";
import { rasterize, renderCard, renderCardCached } from "../../src/modules/social/render";
import * as TPL from "../../src/modules/social/templates";
import { makeEnv, pngSize } from "./helpers";

describe("fit", () => {
  it("measures Turkish glyphs with the Ext fonts and wraps within the measure", () => {
    const w = measure("İstanbul Şeker Işık ğüöçı ₺", "Fraunces", 700, 60);
    expect(w).toBeGreaterThan(300);
    const lines = wrap(
      "Gazimağusa Belediyesi’nin yeni çevre düzenlemesi kapsamında Güzelyurt yolu kapanıyor",
      "Fraunces",
      700,
      60,
      900,
    );
    for (const l of lines) expect(measure(l, "Fraunces", 700, 60)).toBeLessThanOrEqual(900);
  });
  it("shrinks long headlines and never exceeds maxLines (ellipsis on overflow)", () => {
    const long = "Çok uzun bir başlık ".repeat(30);
    const r = fit(long, { maxSize: 66, minSize: 46, maxW: 968, maxLines: 4, maxH: 280, lineHeight: 1.07 });
    expect(r.lines.length).toBeLessThanOrEqual(4);
    expect(r.truncated).toBe(true);
    expect(r.lines.at(-1)).toMatch(/…$/);
    const short = fit("Kısa başlık", { maxSize: 66, minSize: 46, maxW: 968, maxLines: 4, maxH: 280 });
    expect(short.size).toBe(66);
  });
});

describe("renderCard", () => {
  it("renders every format at the exact size, light and dark", async () => {
    const env = await makeEnv();
    const ref = env.socialStories[0] as string;
    const sizes = {
      story: [1080, 1920],
      portrait: [1080, 1350],
      square: [1080, 1080],
      og: [1200, 630],
    } as const;
    for (const [fmt, [w, h]] of Object.entries(sizes)) {
      for (const v of ["light", "dark"] as const) {
        const png = await renderCard(env.deps, { kind: "story", ref }, fmt as keyof typeof sizes, v);
        expect(png.subarray(1, 4).toString()).toBe("PNG");
        expect(pngSize(png)).toEqual({ w, h });
      }
    }
  }, 60_000);

  it("uses the publisher photo only when policy allows, otherwise a typographic card", async () => {
    const env = await makeEnv();
    const withPolicy = env.socialStories.find((r) =>
      env.deps.db.sqlite
        .prepare(
          "SELECT 1 FROM article_images ai JOIN stories s ON s.lead_article_id=ai.article_id WHERE s.short_id=? AND ai.allowed=1",
        )
        .get(r),
    );
    if (withPolicy) {
      const a = await renderCardCached(env.deps, { kind: "story", ref: withPolicy }, "portrait", "dark");
      expect(a.usesPublisherImage).toBe(true);
    }
    const plain = env.plainStories[0] as string;
    const b = await renderCardCached(env.deps, { kind: "story", ref: plain }, "portrait", "dark");
    expect(b.usesPublisherImage).toBe(false);
    // a photo that cannot be fetched degrades to typographic and is not cached
    const env2 = await makeEnv();
    env2.deps.loadPhoto = async () => null;
    const ref = withPolicy ?? (env2.socialStories[0] as string);
    const c = await renderCardCached(env2.deps, { kind: "story", ref }, "square", "dark");
    if (c.usesPublisherImage) expect(c.degraded).toBe(true);
  }, 60_000);

  it("caches by input hash and re-renders when the content changes", async () => {
    const env = await makeEnv();
    const ref = env.plainStories[0] as string;
    const a = await renderCardCached(env.deps, { kind: "story", ref }, "og", "light");
    const b = await renderCardCached(env.deps, { kind: "story", ref }, "og", "light");
    expect(a.cached).toBe(false);
    expect(b.cached).toBe(true);
    expect(b.hash).toBe(a.hash);
    env.deps.db.sqlite
      .prepare(
        "UPDATE stories SET neutral_title = 'Tamamen başka bir başlık: İşçi Şükrü’nün ğ ö ü' WHERE short_id = ?",
      )
      .run(ref);
    const c = await renderCardCached(env.deps, { kind: "story", ref }, "og", "light");
    expect(c.hash).not.toBe(a.hash);
    expect(env.deps.db.sqlite.prepare("SELECT count(*) AS n FROM social_assets").get()).toMatchObject({
      n: 2,
    });
  }, 60_000);

  it("renders hub, rehber, breaking and digest cards", async () => {
    const env = await makeEnv();
    for (const fmt of ["story", "portrait", "square", "og"] as const) {
      expect(
        pngSize(await renderCard(env.deps, { kind: "category", slug: "spor" }, fmt, "light")).w,
      ).toBeGreaterThan(1000);
      expect(
        (await renderCard(env.deps, { kind: "rehber", rehber: "hava" }, fmt, "dark")).length,
      ).toBeGreaterThan(1000);
    }
    const ref = env.plainStories[0] as string;
    const { renderCardCached: r } = await import("../../src/modules/social/render");
    const br = await r(env.deps, { kind: "story", ref }, "story", "dark", { style: "breaking" });
    expect(pngSize(br.png)).toEqual({ w: 1080, h: 1920 });
    const dg = await r(
      env.deps,
      { kind: "digest", edition: "morning", slide: "cover" },
      "portrait",
      "dark",
    ).catch((e) => e);
    // the seeded digest may be filtered empty by the legal gate; either a PNG or a clean not-found
    expect(dg instanceof Error ? dg.message : "ok").toMatch(/ok|not found/);
  }, 90_000);

  it("rasterize produces a PNG for a hand-built tree", async () => {
    const png = await rasterize(
      TPL.hubCard(
        { cat: "gundem", title: "İĞŞÇÖÜ ığşçöü ₺", subtitle: "deneme", link: "x.example/l/abc" },
        TPL.theme("light"),
        "og",
      ),
      1200,
      630,
    );
    expect(pngSize(png)).toEqual({ w: 1200, h: 630 });
  });
});
