import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { densityInitScript, parseDensity } from "../src/features/home/density";
import { titleCaseName } from "../src/features/rehber/format";
import { nextTextSize, parseTextSize, textInitScript } from "../src/features/story/text-size";
import { CLIENT_NAMESPACES } from "../src/lib/client-messages";
import en from "../src/messages/en.json";
import tr from "../src/messages/tr.json";

const tokens = readFileSync(new URL("../src/styles/build/tokens.css", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles/readable.css", import.meta.url), "utf8");

describe("G07/G08 type scale", () => {
  it("every --ada-type size is rem, never px", () => {
    const sizes = [...tokens.matchAll(/--ada-type-[a-z0-9-]+-(?:size|line):\s*([^;]+);/g)].map(
      (m) => m[1] ?? "",
    );
    expect(sizes.length).toBeGreaterThan(30);
    expect(sizes.filter((v) => v.trim().endsWith("px"))).toEqual([]);
  });
  it("no UI text under 13px (0.8125rem) anywhere in the scale", () => {
    const px = [...tokens.matchAll(/--ada-type-[a-z0-9-]+-size:\s*([\d.]+)rem;/g)].map(
      (m) => Number(m[1]) * 16,
    );
    expect(Math.min(...px)).toBeGreaterThanOrEqual(13);
  });
  it("body text is at least 16px and meta at least 14px", () => {
    const get = (n: string) =>
      Number(new RegExp(`--ada-type-${n}-size:\\s*([\\d.]+)rem;`).exec(tokens)?.[1]) * 16;
    expect(get("body")).toBeGreaterThanOrEqual(16);
    expect(get("body-sm")).toBeGreaterThanOrEqual(14);
    expect(get("label")).toBeGreaterThanOrEqual(14);
  });
});

describe("G11 tab bar css", () => {
  it("clears fixed layers with --ada-tabbar-h and is phone only", () => {
    expect(css).toContain("--ada-tabbar-h");
    expect(css).toContain("max-width: 767.98px");
    expect(css).toContain(".ada-above-tabbar");
  });
});

describe("G33 density", () => {
  it("parses the cookie value, defaulting to cards", () => {
    expect(parseDensity("list")).toBe("list");
    expect(parseDensity("card")).toBe("card");
    expect(parseDensity("nonsense")).toBe("card");
    expect(parseDensity(undefined)).toBe("card");
  });
  it("pre-paint script sets data-density only for list", () => {
    const run = (cookie: string) => {
      const attrs: Record<string, string> = {};
      runInNewContext(densityInitScript, {
        document: { cookie, documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } },
      });
      return attrs;
    };
    expect(run("a=1; ada-density=list")).toEqual({ "data-density": "list" });
    expect(run("ada-density=card")).toEqual({});
    expect(run("")).toEqual({});
  });
});

describe("Yazi boyutu", () => {
  it("cycles m -> l -> xl -> m and ignores junk", () => {
    expect(nextTextSize("m")).toBe("l");
    expect(nextTextSize("l")).toBe("xl");
    expect(nextTextSize("xl")).toBe("m");
    expect(parseTextSize("huge")).toBe("m");
  });
  it("pre-paint script maps the cookie to data-text", () => {
    const attrs: Record<string, string> = {};
    runInNewContext(textInitScript, {
      document: {
        cookie: "ada-text=xl",
        documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
      },
    });
    expect(attrs).toEqual({ "data-text": "xl" });
  });
});

describe("new copy exists in tr and en and is shipped to the client", () => {
  const paths = [
    "Shell.tabbar.news",
    "Shell.tabbar.me",
    "Engage.density.list",
    "Pages.story.bar.whatsappLong",
    "PushHelp.ios.s3",
    "PushHelp.denied.a3",
    "PushHelp.prefs.quietHint",
    "Home.district.title",
    "Rest.rehber.hub.mine",
    "Rest.rehber.hub.pharmacyTitle",
  ];
  const at = (o: unknown, p: string) =>
    p.split(".").reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o);
  it.each(paths)("%s", (p) => {
    expect(typeof at(tr, p)).toBe("string");
    expect(typeof at(en, p)).toBe("string");
  });
  it("client-side namespaces include the new client components", () => {
    for (const ns of ["Pages.story.bar", "PushHelp", "Home.district", "Rest.rehber.hub", "Shell", "Engage"]) {
      expect(CLIENT_NAMESPACES).toContain(ns as never);
    }
  });
});

describe("Rehber names", () => {
  it("title-cases ALL CAPS Turkish names and leaves mixed case alone", () => {
    expect(titleCaseName("NECLA EMİN ECZANESİ")).toBe("Necla Emin Eczanesi");
    expect(titleCaseName("IŞIK ECZANESİ")).toBe("Işık Eczanesi");
    expect(titleCaseName("Mavi Eczane")).toBe("Mavi Eczane");
    expect(titleCaseName("ADA-ECZANE (MERKEZ)")).toBe("Ada-Eczane (Merkez)");
  });
});
