import { categoryColors, categoryIds, colors, glass } from "../../../packages/design-tokens/src/tokens.ts";

/**
 * Android widget colors (modules/ada-widgets/android/src/main/res/values*\/ada_colors.xml), generated from the design
 * tokens so the widgets can never drift from the app. Light -> values/, dark -> values-night/.
 */

/** `#RRGGBB` or `rgba(r,g,b,a)` -> Android `#AARRGGBB`. */
export function argb(input: string, alphaScale = 1): string {
  const hex = (n: number) =>
    Math.round(Math.max(0, Math.min(255, n)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(input.trim());
  if (m)
    return `#${hex(Number(m[4] ?? 1) * alphaScale * 255)}${hex(Number(m[1]))}${hex(Number(m[2]))}${hex(Number(m[3]))}`;
  const h = input.replace("#", "").toUpperCase();
  if (alphaScale === 1) return `#${h}`;
  return `#${hex(alphaScale * 255)}${h}`;
}

export type Mode = "light" | "dark";

export function colorEntries(mode: Mode): [string, string][] {
  const c = colors[mode];
  const g = glass[mode];
  const out: [string, string][] = [
    ["ada_bg", argb(c.bg)],
    ["ada_bg_sunken", argb(c.bgSunken)],
    ["ada_surface", argb(c.surface)],
    ["ada_row_fill", argb(c.surface, 0.72)], // frosted row: translucent surface
    ["ada_text1", argb(c.text1)],
    ["ada_text2", argb(c.text2)],
    ["ada_text3", argb(c.text3)],
    ["ada_brand", argb(c.brand)],
    ["ada_accent", argb(c.accent)],
    ["ada_breaking", argb(c.breaking)],
    ["ada_on_breaking", argb(c.onBreaking)],
    ["ada_border", argb(c.border)],
    // always-light text on photos (the scrim behind it is dark in both modes)
    ["ada_on_image", argb(colors.light.surface)],
    ["ada_scrim", argb(c.imageScrim)],
    ["ada_scrim_mid", argb(c.imageScrim, 0.7)],
    ["ada_glass_hi", argb(g.specular, 0.4)], // specular sheen from the top-end corner
    ["ada_glass_edge", argb(g.edge)], // 1 dp rim (pure black/white page: the rim is the only edge)
    ["ada_sc_breaking", argb(c.breaking)],
    ["ada_sc_search", argb(c.brand)],
    ["ada_sc_short", argb(categoryColors[mode].ekonomi.fill)],
  ];
  for (const id of categoryIds) {
    const t = categoryColors[mode][id];
    out.push(
      [`ada_cat_${id}_fill`, argb(t.fill)],
      [`ada_cat_${id}_soft`, argb(t.soft)],
      [`ada_cat_${id}_text`, argb(t.softText)],
    );
  }
  return out;
}

export function colorsXml(mode: Mode): string {
  const rows = colorEntries(mode).map(([n, v]) => `  <color name="${n}">${v}</color>`);
  return `<?xml version="1.0" encoding="utf-8"?>\n<!-- GENERATED from packages/design-tokens by plugins/android-colors.ts (${mode}). Do not edit. -->\n<resources>\n${rows.join("\n")}\n</resources>\n`;
}
