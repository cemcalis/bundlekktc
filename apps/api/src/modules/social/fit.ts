import { loadFonts } from "./fonts";

/** Headline auto-fit: measure with the real font files, wrap greedily, pick the largest size that fits, balance lines. */
export function measure(text: string, family: string, weight: number, size: number, tracking = 0): number {
  const fonts = loadFonts().ot[`${family}-${weight}`] ?? [];
  let x = 0;
  let prev: { f: unknown; g: unknown } | null = null;
  for (const ch of text) {
    const f = fonts.find((ft) => ft.charToGlyphIndex(ch) > 0) ?? fonts[0];
    if (!f) continue;
    const g = f.charToGlyph(ch);
    const sc = size / f.unitsPerEm;
    if (prev && prev.f === f) {
      const k = f.getKerningValue(prev.g, g);
      if (Number.isFinite(k)) x += k * sc;
    }
    x += g.advanceWidth * sc + tracking * size;
    prev = { f, g };
  }
  return x;
}

export function wrap(
  text: string,
  family: string,
  weight: number,
  size: number,
  maxW: number,
  tracking = 0,
): string[] {
  const words = text.trim().split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (!cur || measure(t, family, weight, size, tracking) <= maxW) cur = t;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Cut to maxLines; ellipsize the last line (typographic ellipsis). */
export function clamp(
  lines: string[],
  maxLines: number,
  family: string,
  weight: number,
  size: number,
  maxW: number,
  tracking = 0,
): { lines: string[]; truncated: boolean } {
  if (lines.length <= maxLines) return { lines, truncated: false };
  const out = lines.slice(0, maxLines);
  const last = (out[maxLines - 1] ?? "").split(" ");
  while (last.length > 1 && measure(`${last.join(" ")}…`, family, weight, size, tracking) > maxW) last.pop();
  out[maxLines - 1] = `${last.join(" ").replace(/[,.;:–-]+$/, "")}…`;
  return { lines: out, truncated: true };
}

export interface FitOptions {
  family?: string;
  weight?: number;
  maxSize: number;
  minSize: number;
  step?: number;
  maxW: number;
  maxLines: number;
  maxH?: number;
  lineHeight?: number;
  tracking?: number;
}
export interface FitResult {
  size: number;
  lines: string[];
  height: number;
  truncated: boolean;
}

export function fit(text: string, o: FitOptions): FitResult {
  const { family = "Fraunces", weight = 700, maxSize, minSize, step = 2, maxW, maxLines } = o;
  const { maxH = Number.POSITIVE_INFINITY, lineHeight = 1.08, tracking = 0 } = o;
  let chosen: { size: number; lines: string[] } | null = null;
  for (let s = maxSize; s >= minSize; s -= step) {
    const lines = wrap(text, family, weight, s, maxW, tracking);
    if (lines.length <= maxLines && lines.length * s * lineHeight <= maxH) {
      chosen = { size: s, lines };
      break;
    }
  }
  let truncated = false;
  if (!chosen) {
    const c = clamp(
      wrap(text, family, weight, minSize, maxW, tracking),
      maxLines,
      family,
      weight,
      minSize,
      maxW,
      tracking,
    );
    chosen = { size: minSize, lines: c.lines };
    truncated = c.truncated;
  }
  const n = chosen.lines.length;
  if (n > 1 && !truncated) {
    let lo = maxW * 0.55;
    let hi = maxW;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (wrap(text, family, weight, chosen.size, mid, tracking).length <= n) hi = mid;
      else lo = mid;
    }
    chosen.lines = wrap(text, family, weight, chosen.size, hi + 1, tracking);
  }
  return { ...chosen, height: Math.round(chosen.lines.length * chosen.size * lineHeight), truncated };
}
