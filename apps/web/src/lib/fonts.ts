import localFont from "next/font/local";

/**
 * Self-hosted fonts (BRIEF §8, DESIGN §4). Each family is split into a `latin` and a `latin-ext` face
 * with explicit unicode-range so the browser only downloads what the text needs (Turkish İ ğ ş ₺
 * live in latin-ext). `adjustFontFallback` generates size-adjusted fallbacks: no CLS on swap.
 * The two CSS variables are merged into `--font-fraunces` / `--font-manrope` in globals.css.
 */

const frauncesLatin = localFont({
  variable: "--ff-fraunces-latin",
  display: "swap",
  adjustFontFallback: "Times New Roman",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
  src: [
    {
      path: "../../../../node_modules/@fontsource/fraunces/files/fraunces-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../../../node_modules/@fontsource/fraunces/files/fraunces-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
});
const frauncesExt = localFont({
  variable: "--ff-fraunces-ext",
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
  src: [
    {
      path: "../../../../node_modules/@fontsource/fraunces/files/fraunces-latin-ext-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../../../node_modules/@fontsource/fraunces/files/fraunces-latin-ext-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
});
const manropeLatin = localFont({
  variable: "--ff-manrope-latin",
  display: "swap",
  adjustFontFallback: "Arial",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
  // One variable file (24.8 kB) instead of three static weights (42.5 kB): weights 200-800, same glyphs.
  src: [
    {
      path: "../../../../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
      weight: "200 800",
      style: "normal",
    },
  ],
});
const manropeExt = localFont({
  variable: "--ff-manrope-ext",
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
  src: [
    {
      path: "../../../../node_modules/@fontsource/manrope/files/manrope-latin-ext-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../../node_modules/@fontsource/manrope/files/manrope-latin-ext-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../../../node_modules/@fontsource/manrope/files/manrope-latin-ext-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
});

/** Class names to put on <html>. */
export const fontClassName = [
  frauncesLatin.variable,
  frauncesExt.variable,
  manropeLatin.variable,
  manropeExt.variable,
].join(" ");
