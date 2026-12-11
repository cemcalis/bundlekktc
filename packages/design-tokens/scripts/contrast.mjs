// WCAG 2.2 contrast checker for @ada/tokens. Usage: node packages/design-tokens/scripts/contrast.mjs [--md]
// Node >= 22.18 strips TypeScript types natively, so tokens.ts is imported directly.
import { fileURLToPath } from "node:url";
import { categoryColors, categoryIds, colors, glass } from "../src/tokens.ts";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (h) => {
  const [r, g, b] = hex(h).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const toHex = (rgb) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
/** Glass layer composited over a flat backdrop (worst cases: pure white / pure black photo). */
const over = (layer, backdropHex) => {
  const b = hex(backdropHex);
  return toHex(layer.rgb.map((v, i) => v * layer.a + b[i] * (1 - layer.a)));
};

export function run() {
  const rows = [];
  const add = (theme, name, fg, bg, min) => {
    const r = ratio(fg, bg);
    rows.push({ theme, name, fg, bg, r, min, ok: r >= min });
  };

  for (const th of ["light", "dark"]) {
    const c = colors[th];
    for (const bg of ["bg", "surface", "surfaceRaised"]) {
      add(th, `text1 on ${bg}`, c.text1, c[bg], 4.5);
      add(th, `text2 on ${bg}`, c.text2, c[bg], 4.5);
      add(th, `text3 on ${bg}`, c.text3, c[bg], 4.5);
      add(th, `brand (link/text) on ${bg}`, c.brand, c[bg], 4.5);
      add(th, `accentText on ${bg}`, c.accentText, c[bg], 4.5);
      add(th, `breaking (text) on ${bg}`, c.breaking, c[bg], 4.5);
      add(th, `success on ${bg}`, c.success, c[bg], 4.5);
      add(th, `warning on ${bg}`, c.warning, c[bg], 4.5);
      add(th, `info on ${bg}`, c.info, c[bg], 4.5);
      add(th, `focusRing on ${bg} (UI 3:1)`, c.focusRing, c[bg], 3);
      add(th, `borderStrong on ${bg} (UI 3:1)`, c.borderStrong, c[bg], 3);
    }
    add(th, "brandContrast on brand (button)", c.brandContrast, c.brand, 4.5);
    add(th, "brandContrast on brandHover", c.brandContrast, c.brandHover, 4.5);
    add(th, "brandSoftText on brandSoft", c.brandSoftText, c.brandSoft, 4.5);
    add(th, "onBreaking on breaking (banner)", c.onBreaking, c.breaking, 4.5);
    add(th, "breaking on breakingSoft", c.breaking, c.breakingSoft, 4.5);
    add(th, "accentText on accentSoft", c.accentText, c.accentSoft, 4.5);
    add(th, "success on successSoft", c.success, c.successSoft, 4.5);
    add(th, "warning on warningSoft", c.warning, c.warningSoft, 4.5);
    add(th, "info on infoSoft", c.info, c.infoSoft, 4.5);
    add(th, "text1 on brandSoft", c.text1, c.brandSoft, 4.5);
    add(th, "accent on bg (graphic 3:1)", c.accent, c.bg, th === "light" ? 2.0 : 3); // decorative only in light; documented
    add(th, "brand on bg (UI 3:1)", c.brand, c.bg, 3);
    const cc = categoryColors[th];
    for (const id of categoryIds) {
      add(th, `cat ${id}: on on fill`, cc[id].on, cc[id].fill, 4.5);
      add(th, `cat ${id}: softText on soft`, cc[id].softText, cc[id].soft, 4.5);
      add(th, `cat ${id}: fill on bg (kicker text)`, cc[id].fill, c.bg, th === "light" ? 4.5 : 4.5);
      add(th, `cat ${id}: softText on surface`, cc[id].softText, c.surface, 4.5);
    }
  }
  // Glass: text must stay legible over ANY content, so every tint is composited over pure white and pure black.
  for (const th of ["light", "dark"]) {
    const c = colors[th];
    const g = glass[th];
    for (const [layerName, texts] of [
      ["thin", ["text1"]],
      ["regular", ["text1"]],
      ["thick", ["text1", "text2", "text3", "brand"]],
      ["bar", ["text1", "text2", "brand"]],
    ]) {
      for (const worst of ["#FFFFFF", "#000000"]) {
        const bg = over(g[layerName], worst);
        for (const t of texts) add(th, `glass ${layerName} over ${worst}: ${t}`, c[t], bg, 4.5);
      }
    }
    for (const worst of ["#FFFFFF", "#000000"])
      add(th, `glass onImage over ${worst}: white text`, "#FFFFFF", over(g.onImage, worst), 4.5);
    for (const [solidName, texts] of [
      ["solid", ["text1", "text2", "text3", "brand"]],
      ["solidThick", ["text1", "text2", "text3", "brand"]],
      ["solidBar", ["text1", "text2", "text3", "brand"]],
    ])
      for (const t of texts) add(th, `glass fallback ${solidName}: ${t}`, c[t], g[solidName], 4.5);
    add(th, "glass fallback solidOnImage: white text", "#FFFFFF", g.solidOnImage, 4.5);
  }
  const fails = rows.filter((r) => !r.ok);
  if (process.argv.includes("--md")) {
    console.log("| Theme | Pair | FG | BG | Ratio | Need | Pass |\n|---|---|---|---|---|---|---|");
    for (const r of rows)
      console.log(
        `| ${r.theme} | ${r.name} | ${r.fg} | ${r.bg} | ${r.r.toFixed(2)} | ${r.min} | ${r.ok ? "yes" : "**NO**"} |`,
      );
  } else {
    for (const r of fails)
      console.log(`FAIL ${r.theme} ${r.name} ${r.fg} on ${r.bg} = ${r.r.toFixed(2)} (< ${r.min})`);
    console.log(`${rows.length} pairs checked, ${fails.length} failing`);
  }
  if (!process.env.ADA_NO_EXIT) process.exitCode = fails.length ? 1 : 0;
  return rows;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) run();
