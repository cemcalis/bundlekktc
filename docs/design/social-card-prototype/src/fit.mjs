// Headline auto-fit: measure with the real font files, wrap greedily, pick the largest size that fits, then BALANCE the lines.
import { otFonts } from './env.mjs';

export function measure(text, family, weight, size, tracking = 0) {
  const fonts = otFonts[`${family}-${weight}`];
  let x = 0; let prev = null;
  for (const ch of text) {
    const f = fonts.find((ft) => ft.charToGlyphIndex(ch) > 0) ?? fonts[0];
    const g = f.charToGlyph(ch); const sc = size / f.unitsPerEm;
    if (prev && prev.f === f) { const k = f.getKerningValue(prev.g, g); if (Number.isFinite(k)) x += k * sc; }
    x += g.advanceWidth * sc + tracking * size; prev = { f, g };
  }
  return x;
}

export function wrap(text, family, weight, size, maxW, tracking = 0) {
  const words = text.trim().split(/\s+/); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (!cur || measure(t, family, weight, size, tracking) <= maxW) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Cut to maxLines, ellipsize the last line if needed (typographic ellipsis). */
export function clamp(lines, maxLines, family, weight, size, maxW, tracking = 0) {
  if (lines.length <= maxLines) return { lines, truncated: false };
  const out = lines.slice(0, maxLines); let last = out[maxLines - 1].split(' ');
  while (last.length > 1 && measure(`${last.join(' ')}…`, family, weight, size, tracking) > maxW) last.pop();
  out[maxLines - 1] = `${last.join(' ').replace(/[,.;:–-]+$/, '')}…`;
  return { lines: out, truncated: true };
}

/** fit(text, {family, weight, maxSize, minSize, step, maxW, maxLines, maxH, lineHeight, tracking}) -> {size, lines, height, truncated} */
export function fit(text, o) {
  const { family = 'Fraunces', weight = 700, maxSize, minSize, step = 2, maxW, maxLines, maxH = Infinity, lineHeight = 1.08, tracking = 0 } = o;
  let chosen = null;
  for (let s = maxSize; s >= minSize; s -= step) {
    const lines = wrap(text, family, weight, s, maxW, tracking);
    if (lines.length <= maxLines && lines.length * s * lineHeight <= maxH) { chosen = { size: s, lines }; break; }
  }
  let truncated = false;
  if (!chosen) {
    const s = minSize; const c = clamp(wrap(text, family, weight, s, maxW, tracking), maxLines, family, weight, s, maxW, tracking);
    chosen = { size: s, lines: c.lines }; truncated = c.truncated;
  }
  // balance: shrink the measure while the line count stays the same (avoids a one-word last line)
  const n = chosen.lines.length;
  if (n > 1 && !truncated) {
    let lo = maxW * 0.55; let hi = maxW;
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (wrap(text, family, weight, chosen.size, mid, tracking).length <= n) hi = mid; else lo = mid; }
    chosen.lines = wrap(text, family, weight, chosen.size, hi + 1, tracking);
  }
  return { ...chosen, height: Math.round(chosen.lines.length * chosen.size * lineHeight), truncated };
}
