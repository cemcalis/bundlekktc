import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const SCRIPT = path.join(ROOT, "scripts/build-brand-assets.mjs");

function build(name: string) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), `brand-kit-${name.replace(/\W/g, "")}-`));
  execFileSync(process.execPath, [SCRIPT], {
    cwd: ROOT,
    env: { ...process.env, ADA_BRAND_OUT: out, ADA_BRAND_NAME: name },
    stdio: "pipe",
  });
  return out;
}
const read = (dir: string, rel: string) => fs.readFileSync(path.join(dir, rel), "utf8");

// PNG: IHDR colour type byte (offset 25): 2 = RGB, 6 = RGBA
const colourType = (f: string) => fs.readFileSync(f).readUInt8(25);
const size = (f: string) => {
  const b = fs.readFileSync(f);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe("build-brand-assets", () => {
  // names are built from parts so a future `pnpm rename-brand` text replace cannot change what the test compares
  const a = build(["A", "da"].join(""));
  const b = build("Wwwwww Mmmmmm Kıbrıs Haber");

  it("emits the full kit", () => {
    for (const f of [
      "mark.svg",
      "mark-mono-dark.svg",
      "mark-mono-light.svg",
      "lockup-horizontal.svg",
      "lockup-stacked.svg",
      "favicon.svg",
      "favicon.ico",
      "png/app-icon-1024.png",
      "png/app-icon-dark-1024.png",
      "png/android-adaptive-foreground-1024.png",
      "png/android-adaptive-monochrome-1024.png",
      "png/notification-icon-96.png",
      "png/maskable-512.png",
      "png/og-default-1200x630.png",
      "ios/AppIcon.icon/icon.json",
      "email/logo-light@2x.png",
      "print/lockup-1color-black.svg",
      "sheets/contact-sheet.png",
    ])
      expect(fs.existsSync(path.join(a, f)), f).toBe(true);
  });

  it("iOS icons are opaque 1024 squares (App Store rejects alpha)", () => {
    for (const n of ["app-icon-1024", "app-icon-dark-1024", "app-icon-tinted-1024"]) {
      const f = path.join(a, `png/${n}.png`);
      expect(size(f)).toEqual([1024, 1024]);
      expect(colourType(f), n).toBe(2);
    }
  });

  it("Android adaptive layers and notification icon have the right shape", () => {
    expect(size(path.join(a, "png/android-adaptive-foreground-1024.png"))).toEqual([1024, 1024]);
    expect(colourType(path.join(a, "png/android-adaptive-foreground-1024.png"))).toBe(6); // alpha
    expect(size(path.join(a, "png/notification-icon-96.png"))).toEqual([96, 96]);
    expect(colourType(path.join(a, "png/notification-icon-96.png"))).toBe(6);
  });

  it("wordmarks are outlines: no live text and no NaN in any SVG", () => {
    for (const dir of [a, b]) {
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".svg"))) {
        const svg = read(dir, f);
        expect(svg, f).not.toMatch(/<text|font-family/);
        expect(svg, f).not.toContain("NaN");
      }
    }
  });

  it("renaming only changes the wordmark: the symbol geometry is name-independent", () => {
    const sym = (d: string) => read(d, "mark.svg");
    expect(sym(a)).toBe(sym(b));
    expect(read(a, "wordmark-ink.svg")).not.toBe(read(b, "wordmark-ink.svg"));
    // a longer name widens the lockup (aspect ratio follows the name)
    const w = (d: string) => Number(read(d, "lockup-horizontal.svg").match(/width="(\d+)"/)?.[1]);
    expect(w(b)).toBeGreaterThan(w(a));
  });

  it("Icon Composer package references its foreground layer", () => {
    const json = JSON.parse(read(a, "ios/AppIcon.icon/icon.json"));
    expect(json.groups[0].layers[0]["image-name"]).toBe("foreground.png");
    expect(fs.existsSync(path.join(a, "ios/AppIcon.icon/Assets/foreground.png"))).toBe(true);
  });
});
