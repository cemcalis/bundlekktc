// Brand slot for social cards: the generated lockup (symbol + outlined wordmark) from apps/api/data/social/*.
// Written by scripts/build-brand-assets.mjs (re-run by `pnpm rename-brand`), so cards follow the brand name with no code change.
// ada-allow-color-file: luminance check on a caller-supplied color; no color is defined here.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { svgUri } from "./art";

export type LockupTone = "ink" | "white";
export type Lockup = { uri: string; aspect: number };

const DIRS = [
  fileURLToPath(new URL("../../../data/social/", import.meta.url)),
  resolve(process.cwd(), "data/social/"),
  resolve(process.cwd(), "apps/api/data/social/"),
];
const find = (name: string) => DIRS.map((d) => resolve(d, name)).find((p) => existsSync(p));

const cache = new Map<LockupTone, Lockup | null>();

/** The lockup as a data URI + width/height ratio, or null when the kit has not been generated yet. */
export function brandLockup(tone: LockupTone): Lockup | null {
  if (cache.has(tone)) return cache.get(tone) ?? null;
  let out: Lockup | null = null;
  const svg = find(`lockup-${tone}.svg`);
  const meta = find("brand-meta.json");
  if (svg && meta) {
    const aspect = Number(JSON.parse(readFileSync(meta, "utf8")).lockupAspect);
    if (Number.isFinite(aspect) && aspect > 0) out = { uri: svgUri(readFileSync(svg, "utf8")), aspect };
  }
  cache.set(tone, out);
  return out;
}

const lum = (hex: string) => {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** Light wordmark on dark artwork, ink wordmark on light artwork. `color` is the caller's text color when it forces one. */
export function lockupTone(themeName: string, color?: string): LockupTone {
  if (color && /^#[0-9a-fA-F]{6}/.test(color)) return lum(color) > 0.6 ? "white" : "ink";
  return themeName === "dark" ? "white" : "ink";
}
