import { describe, expect, it } from "vitest";
import {
  buildCaption,
  type CaptionKind,
  type CaptionPlatform,
  hashtagsFor,
  loadTemplates,
} from "../../src/modules/social/captions";
import {
  classifyUa,
  clickStats,
  pruneClicks,
  recordClick,
  resolveCode,
  shortLinkFor,
} from "../../src/modules/social/links";
import { buildStoryShare } from "../../src/modules/social/share";
import { makeEnv } from "./helpers";

const PLATFORMS: CaptionPlatform[] = [
  "instagram_story",
  "instagram_post",
  "instagram_carousel",
  "facebook_post",
  "whatsapp_message",
  "whatsapp_digest",
];
const KINDS: CaptionKind[] = [
  "standard",
  "breaking",
  "digest_morning",
  "digest_evening",
  "weekly_recap",
  "services_daily",
  "pharmacy_duty",
  "weather_alert",
];

describe("caption template library", () => {
  for (const lang of ["tr", "en"] as const) {
    it(`${lang}: every platform x kind has >= 4 distinct variants and placeholders are known`, () => {
      const t = loadTemplates(lang);
      for (const p of PLATFORMS)
        for (const k of KINDS) {
          const v = t.templates[p][k];
          expect(v.length, `${p}/${k}`).toBeGreaterThanOrEqual(4);
          expect(new Set(v).size).toBe(v.length);
          for (const s of v)
            for (const m of s.matchAll(/\{(\w+)\}/g))
              expect([
                "headline",
                "summary",
                "source",
                "sources_count",
                "more",
                "time",
                "date",
                "items",
                "lines",
                "link",
                "ai_label",
                "hashtags",
                "category",
                "brand",
              ]).toContain(m[1]);
        }
      expect(t.aiLabel.length).toBeGreaterThanOrEqual(4);
    });
  }
  it("hashtag sets: Instagram 8-12, Facebook at most 3, deduplicated, brand from config", () => {
    for (const cat of ["gundem", "siyaset", "ekonomi", "spor", "teknoloji", "yasam", "magazin", "dunya"]) {
      const ig = hashtagsFor("instagram", cat, ["girne"]);
      expect(ig.length).toBeGreaterThanOrEqual(8);
      expect(ig.length).toBeLessThanOrEqual(12);
      expect(new Set(ig.map((h) => h.toLowerCase())).size).toBe(ig.length);
      expect(hashtagsFor("facebook", cat, []).length).toBeLessThanOrEqual(3);
    }
  });
  const base = {
    seed: "abcd1234",
    headline: "Girne’de *yeni* yol _açıldı_",
    summary: "Belediye açıklama yaptı.",
    source: "Örnek Gazete",
    sourcesCount: 3,
    time: "10:37",
    link: "https://x.example/l/abc",
    category: "gundem",
  };
  it("WhatsApp: *bold* headline, _italic_ source, markers inside text stripped, AI label line", () => {
    const c = buildCaption({ ...base, platform: "whatsapp_message", kind: "standard", ai: true });
    expect(c.text).toContain("*Girne’de yeni yol açıldı*");
    expect(c.text).toContain("_Örnek Gazete_");
    expect(c.text).toContain("https://x.example/l/abc");
    expect(c.text).toMatch(/yapay zek|AI/i);
  });
  it("Instagram captions never contain a clickable link and fit the limit; Facebook carries the short link", () => {
    for (const p of ["instagram_story", "instagram_post", "instagram_carousel"] as const) {
      const c = buildCaption({ ...base, platform: p, kind: "standard" });
      expect(c.text).not.toMatch(/https?:\/\//);
      expect(c.text.length).toBeLessThanOrEqual(2200);
    }
    const fb = buildCaption({ ...base, platform: "facebook_post", kind: "standard" });
    expect(fb.text).toContain("https://x.example/l/abc");
    expect((fb.text.match(/#/g) ?? []).length).toBeLessThanOrEqual(3);
  });
  it("breaking uses only the red dot emoji; neutral wording; sensitive classes get no emoji", () => {
    const b = buildCaption({ ...base, platform: "facebook_post", kind: "breaking" });
    expect(b.text.startsWith("🔴")).toBe(true);
    const s = buildCaption({
      ...base,
      platform: "facebook_post",
      kind: "standard",
      sensitiveClass: "disaster",
    });
    expect(s.text).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(b.text).not.toMatch(/inanılmaz|şok|bomba/i);
  });
  it("is deterministic per seed and drops lines with empty placeholders", () => {
    const a = buildCaption({ ...base, platform: "facebook_post", kind: "standard" });
    const b = buildCaption({ ...base, platform: "facebook_post", kind: "standard" });
    expect(a).toEqual(b);
    const noSummary = buildCaption({ ...base, summary: "", platform: "facebook_post", kind: "standard" });
    expect(noSummary.text).not.toContain("{");
  });
  it("digest items are numbered and capped at 5", () => {
    const c = buildCaption({
      platform: "whatsapp_digest",
      kind: "digest_morning",
      seed: "d",
      date: "26 Kasım 2026",
      items: ["a", "b", "c", "d", "e", "f"],
      link: "https://x.example/l/z",
    });
    expect(c.text).toContain("1️⃣ a");
    expect(c.text).not.toContain("f\n");
  });
});

describe("short links", () => {
  it("is idempotent per subject/channel, adds UTM, differs per channel", async () => {
    const { deps } = await makeEnv();
    const subj = { kind: "story" as const, id: "abcd1234", path: "/haber/x-abcd1234" };
    const a = shortLinkFor(deps, subj, "whatsapp");
    const b = shortLinkFor(deps, subj, "whatsapp");
    const c = shortLinkFor(deps, subj, "instagram");
    expect(b.code).toBe(a.code);
    expect(c.code).not.toBe(a.code);
    const u = new URL(a.target);
    expect(u.searchParams.get("utm_source")).toBe("whatsapp");
    expect(u.searchParams.get("utm_medium")).toBe("social");
    expect(u.searchParams.get("utm_campaign")).toBe("story");
    expect(a.url).toMatch(/\/l\/[0-9A-Za-z]{6}$/);
  });
  it("records clicks without IP or UA string; classifies coarsely; aggregates; prunes after 90 days", async () => {
    const { deps } = await makeEnv();
    const l = shortLinkFor(deps, { kind: "story", id: "q1", path: "/haber/q-q1" }, "facebook");
    const r = resolveCode(deps, l.code);
    expect(r?.target).toContain("utm_source=facebook");
    recordClick(deps, r as NonNullable<typeof r>, {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari",
      referrer: "https://l.facebook.com/l.php?u=secret&fbclid=zzz",
    });
    recordClick(deps, r as NonNullable<typeof r>, { userAgent: "facebookexternalhit/1.1" });
    const rows = deps.db.sqlite.prepare("SELECT * FROM link_clicks").all() as Record<string, unknown>[];
    expect(rows.map((x) => x.ua_class).sort()).toEqual(["bot", "ios"]);
    expect(JSON.stringify(rows)).not.toMatch(/Mozilla|iPhone|fbclid|secret/);
    expect(rows.find((x) => x.ua_class === "ios")?.referrer_host).toBe("l.facebook.com");
    const day = String(rows[0]?.day);
    expect(clickStats(deps, day, day)).toEqual([{ day, channel: "facebook", clicks: 2, humanClicks: 1 }]);
    expect(pruneClicks(deps, 0)).toBe(0); // same day stays
    deps.db.sqlite.prepare("UPDATE link_clicks SET day = '2026-01-01'").run();
    expect(pruneClicks(deps, 90)).toBe(2);
    expect(classifyUa("Mozilla/5.0 (Linux; Android 14)")).toBe("android");
    expect(classifyUa(undefined)).toBe("unknown");
    expect(resolveCode(deps, "nope!!")).toBeNull();
  });
});

describe("share kit", () => {
  it("returns cards, tracked links, texts and the autopost verdict", async () => {
    const env = await makeEnv();
    const ref = env.socialStories[0] as string;
    const s = buildStoryShare(env.deps, ref);
    expect(s).not.toBeNull();
    const share = s as NonNullable<typeof s>;
    expect(share.cards.og).toMatch(/\/og\/story\/.+\.png\?f=og/);
    expect(new URL(share.links.whatsapp.target).searchParams.get("utm_source")).toBe("whatsapp");
    expect(share.whatsappText).toContain(share.links.whatsapp.url);
    expect(share.facebookShareUrl).toContain(encodeURIComponent(share.links.facebook.url));
    expect(share.instagram.caption).not.toMatch(/https?:\/\//);
    expect(share.instagram.hashtags.length).toBeGreaterThanOrEqual(8);
    expect(buildStoryShare(env.deps, "zzzzzzzz")).toBeNull();
  });
});
