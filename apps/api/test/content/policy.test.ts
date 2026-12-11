import { effectiveSourcePolicy } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { aiAllowed, canAutopost, canUseImage, clampExcerpt } from "../../src/modules/content";
import { makeSource } from "./helpers";

const pol = (license: Record<string, unknown> = {}) => effectiveSourcePolicy(makeSource({ license }));

describe("clampExcerpt", () => {
  it("returns empty when the source forbids snippets", () => {
    expect(clampExcerpt("Merhaba dünya", pol({ noSnippet: true }))).toBe("");
    expect(clampExcerpt("Merhaba dünya", pol({ reuse: "link-only", aiProcessing: "none" }))).toBe("");
  });
  it("clamps to 300 chars at a word boundary, and honors maxSnippet and display cap", () => {
    const long = "kelime ".repeat(120);
    const a = clampExcerpt(long, pol());
    expect(a.length).toBeLessThanOrEqual(300);
    expect(a.endsWith("…")).toBe(true);
    expect(clampExcerpt(long, pol({ maxSnippet: 100 })).length).toBeLessThanOrEqual(100);
    expect(clampExcerpt(long, pol(), true).length).toBeLessThanOrEqual(180);
  });
  it("collapses whitespace and leaves short text alone", () => {
    expect(clampExcerpt("  a \n b  ", pol())).toBe("a b");
  });
});

describe("canUseImage", () => {
  it("follows the policy flags", () => {
    const p = pol();
    expect(canUseImage(p, "feed")).toBe(p.imageProxyAllowed);
    expect(canUseImage(p, "og")).toBe(p.ogImageAllowed);
    expect(canUseImage(p, "social")).toBe(p.socialImagesAllowed);
  });
});

describe("aiAllowed", () => {
  const story = (o: Record<string, unknown> = {}) =>
    ({
      sensitiveClass: null,
      electionPolitical: false,
      aiBlocked: false,
      sourceCount: 2,
      firstPublishedAt: "2026-11-26T08:00:00Z",
      ...o,
    }) as never;
  it("allows the owner default source", () => {
    expect(aiAllowed({ sources: [makeSource()], electionMode: false, story: story() }).ok).toBe(true);
  });
  it("blocks sources without AI permission", () => {
    const r = aiAllowed({
      sources: [makeSource({ license: { reuse: "snippet+link", aiProcessing: "none" } })],
      electionMode: false,
    });
    expect(r.reasons).toContain("source_policy");
  });
  it("blocks TDM-reserved sources", () => {
    expect(
      aiAllowed({ sources: [makeSource({ license: { tdmReservation: true } })], electionMode: false }).ok,
    ).toBe(false);
  });
  it("blocks election stories only in election mode", () => {
    const s = story({ electionPolitical: true });
    expect(aiAllowed({ sources: [makeSource()], electionMode: false, story: s }).ok).toBe(true);
    expect(aiAllowed({ sources: [makeSource()], electionMode: true, story: s }).reasons).toContain(
      "election",
    );
  });
  it("blocks sensitive classes and aiBlocked", () => {
    expect(
      aiAllowed({ sources: [makeSource()], electionMode: false, story: story({ sensitiveClass: "minor" }) })
        .reasons,
    ).toContain("sensitive");
    expect(
      aiAllowed({ sources: [makeSource()], electionMode: false, story: story({ aiBlocked: true }) }).reasons,
    ).toContain("ai_blocked");
  });
});

describe("canAutopost", () => {
  it("refuses election stories in election mode", () => {
    const st = {
      sensitiveClass: "election",
      electionPolitical: true,
      aiBlocked: false,
      sourceCount: 2,
      firstPublishedAt: "2026-11-26T08:00:00Z",
    } as never;
    const r = canAutopost({
      story: st,
      sources: [makeSource({ license: { reuse: "snippet+ai+social" } })],
      electionMode: true,
    });
    expect(r.ok).toBe(false);
  });
  it("refuses sources without social permission", () => {
    const st = {
      sensitiveClass: null,
      electionPolitical: false,
      aiBlocked: false,
      sourceCount: 2,
      firstPublishedAt: "2026-11-26T08:00:00Z",
    } as never;
    expect(canAutopost({ story: st, sources: [makeSource()], electionMode: false }).ok).toBe(false);
  });
});
