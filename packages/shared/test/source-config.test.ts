import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  effectiveSourcePolicy,
  normalizeLegacySource,
  SourceCatalogSchema,
  type SourceConfig,
  SourceConfigSchema,
} from "../src/contract";

const DIR = new URL("../../../apps/api/data/sources/", import.meta.url).pathname;
const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
const raw = (f: string): Record<string, unknown>[] => JSON.parse(readFileSync(join(DIR, f), "utf8"));

describe("SourceConfigSchema vs the verified catalog", () => {
  it("finds the four catalog files", () => {
    expect(files).toEqual(
      expect.arrayContaining([
        "kktc-english.json",
        "kktc-newspapers.json",
        "kktc-official.json",
        "kktc-portals.json",
      ]),
    );
  });

  it.each(files)("%s: every entry parses", (f) => {
    const res = SourceCatalogSchema.safeParse(raw(f));
    if (!res.success) throw new Error(JSON.stringify(res.error.issues.slice(0, 3), null, 1));
    expect(res.data.length).toBe(raw(f).length);
  });

  const all: SourceConfig[] = files.flatMap((f) => SourceCatalogSchema.parse(raw(f)));
  const byId = (id: string) => all.find((s) => s.id === id) as SourceConfig;

  it("ids are unique", () => {
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
  });

  it("maps the legacy reuse value headline+link to link-only", () => {
    const rawReuse = files
      .flatMap(raw)
      .filter((s) => (s.license as { reuse: string }).reuse === "headline+link");
    expect(rawReuse.length).toBeGreaterThan(0);
    for (const r of rawReuse) expect(byId(r.id as string).license.reuse).toBe("link-only");
  });

  it("derives ai-train=no from notes and restricts AI", () => {
    const ktff = byId("ktff");
    expect(ktff.license.contentSignal.aiTrain).toBe(false);
    expect(effectiveSourcePolicy(ktff).aiAllowed).toBe(false);
    expect(effectiveSourcePolicy(ktff).reasons).toContain("ai-reservation");
  });

  it("defaults are legal-safe: no AI, no social, no og:image unless the catalog says og:image", () => {
    for (const s of all) {
      const p = effectiveSourcePolicy(s);
      expect(p.aiAllowed, s.id).toBe(false); // catalog reuse is snippet+link until an editor reviews it
      expect(p.socialAllowed, s.id).toBe(false);
      expect(p.socialImagesAllowed, s.id).toBe(false);
      expect(s.content.mode, s.id).toBe("summary");
      expect(s.content.fetchArticleForAI, s.id).toBe(false);
      // og:image fetching is opt-in per source and only ever with the og:image strategy (aa opts out)
      if (s.images.ogImage) expect(s.images.strategy, s.id).toBe("og:image");
    }
  });

  it("keeps html adapter blocks and local-time zone", () => {
    const tak = byId("tak");
    const feed = tak.feeds[0];
    expect(feed?.type).toBe("html");
    expect(feed?.html?.dateFormat).toBe("dd.MM.yyyy - HH:mm:ss");
    expect(feed?.html?.dateTimeZone).toBe("Europe/Nicosia");
    expect(feed?.dateTimeZone).toBe("Europe/Nicosia");
  });

  it("derives tosReviewedAt and robotsCheckedAt from the verification date", () => {
    const ct = byId("cyprus-today");
    expect(ct.license.tosReviewed).toBe(true);
    // the 2026-12-05 ToS scan re-stamped the catalog
    expect(ct.license.tosReviewedAt).toBe("2026-12-05");
    expect(ct.license.robotsCheckedAt).toBe("2026-12-05");
    // invariant: reviewed <=> dated
    for (const s of all) expect(s.license.tosReviewed).toBe(s.license.tosReviewedAt !== null);
  });

  it("normalization is idempotent and parse(output) is stable", () => {
    for (const s of all) {
      expect(SourceConfigSchema.parse(s)).toEqual(s);
      const once = normalizeLegacySource(s);
      expect(normalizeLegacySource(once)).toEqual(once);
    }
  });

  it("every enabled source with feeds only uses supported adapters", () => {
    for (const s of all.filter((x) => x.enabled)) {
      for (const f of s.feeds)
        expect(["rss", "atom", "jsonfeed", "wp-json", "sitemap-news", "html"]).toContain(f.type);
    }
  });
});

describe("SourceConfigSchema legal invariants", () => {
  const base = {
    id: "x",
    name: "X",
    shortName: "X",
    homepage: "https://x.example/",
    license: { reuse: "snippet+link" },
    feeds: [],
  };
  it("accepts the minimal legacy shape with defaults", () => {
    const s = SourceConfigSchema.parse(base);
    expect(s.enabled).toBe(false);
    expect(s.license.aiProcessing).toBe("none");
    expect(s.content.mode).toBe("summary");
    expect(s.images.proxy).toBe(true);
  });
  it("aiProcessing needs an AI reuse level", () => {
    const r = SourceConfigSchema.safeParse({
      ...base,
      license: { reuse: "snippet+link", aiProcessing: "excerpt" },
    });
    expect(r.success).toBe(false);
  });
  it("snippet+ai+link implies excerpt AI by default", () => {
    const s = SourceConfigSchema.parse({ ...base, license: { reuse: "snippet+ai+link" } });
    expect(s.license.aiProcessing).toBe("excerpt");
    expect(effectiveSourcePolicy(s).aiAllowed).toBe(true);
    expect(effectiveSourcePolicy(s).socialAllowed).toBe(false);
  });
  it("content.mode=full needs full-licensed and a license reference", () => {
    expect(SourceConfigSchema.safeParse({ ...base, content: { mode: "full" } }).success).toBe(false);
    expect(
      SourceConfigSchema.safeParse({
        ...base,
        license: { reuse: "full-licensed" },
        content: { mode: "full" },
      }).success,
    ).toBe(false);
    const ok = SourceConfigSchema.parse({
      ...base,
      license: { reuse: "full-licensed", fullTextLicenseRef: "LIC-2026-001" },
      content: { mode: "full" },
    });
    expect(effectiveSourcePolicy(ok).fullTextAllowed).toBe(true);
  });
  it("forbidden sources cannot be enabled; article-text fetch needs article-text AI", () => {
    expect(
      SourceConfigSchema.safeParse({ ...base, enabled: true, license: { reuse: "forbidden" } }).success,
    ).toBe(false);
    expect(SourceConfigSchema.safeParse({ ...base, content: { fetchArticleForAI: true } }).success).toBe(
      false,
    );
  });
  it("socialImages needs permission-level reuse; tdm reservation blocks AI", () => {
    expect(
      SourceConfigSchema.safeParse({ ...base, license: { reuse: "snippet+link", socialImages: true } })
        .success,
    ).toBe(false);
    const s = SourceConfigSchema.parse({
      ...base,
      license: { reuse: "snippet+ai+link", tdmReservation: true },
    });
    expect(effectiveSourcePolicy(s).aiAllowed).toBe(false);
  });
  it("html feeds need an html block", () => {
    const r = SourceConfigSchema.safeParse({ ...base, feeds: [{ url: "https://x.example/", type: "html" }] });
    expect(r.success).toBe(false);
  });
  it("link-only hides excerpt and images; bot-challenged hosts are not fetched", () => {
    const s = SourceConfigSchema.parse({
      ...base,
      license: { reuse: "headline+link", notes: 'Cloudflare "Just a moment" challenge' },
    });
    const p = effectiveSourcePolicy(s);
    expect(p.excerptAllowed).toBe(false);
    expect(p.excerptMax).toBe(0);
    expect(p.imageProxyAllowed).toBe(false);
    expect(p.fetchAllowed).toBe(false);
  });
});
