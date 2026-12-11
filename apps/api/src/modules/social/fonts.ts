import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/**
 * Fonts for cards: @fontsource static WOFF (satori cannot read WOFF2 or variable fonts).
 * satori cannot fall back between same-name fonts, so the Latin-Ext subset (İ ğ Ğ ş Ş ₺) is registered as
 * "<Family> Ext" and every style uses a font-family list ("Fraunces, Fraunces Ext").
 */
const req = createRequire(import.meta.url);
const SPEC: [pkg: string, id: string, name: string, weights: number[]][] = [
  ["@fontsource/fraunces", "fraunces", "Fraunces", [600, 700]],
  ["@fontsource/manrope", "manrope", "Manrope", [400, 600, 700]],
];

export interface SatoriFont {
  name: string;
  data: Buffer;
  weight: 400 | 600 | 700;
  style: "normal";
}
// biome-ignore lint/suspicious/noExplicitAny: opentype.js ships no usable types
type OtFont = any;
export interface FontBundle {
  satori: SatoriFont[];
  /** `${family}-${weight}` -> [latin, latin-ext] parsed fonts (for text measurement). */
  ot: Record<string, OtFont[]>;
}

let cached: FontBundle | null = null;
export function loadFonts(): FontBundle {
  if (cached) return cached;
  const opentype = req("opentype.js") as { parse(b: ArrayBuffer): OtFont };
  const satori: SatoriFont[] = [];
  const ot: Record<string, OtFont[]> = {};
  for (const [pkg, id, name, weights] of SPEC) {
    const dir = join(dirname(req.resolve(`${pkg}/package.json`)), "files");
    for (const w of weights) {
      ot[`${name}-${w}`] = [];
      for (const subset of ["latin", "latin-ext"] as const) {
        const data = readFileSync(join(dir, `${id}-${subset}-${w}-normal.woff`));
        satori.push({
          name: subset === "latin" ? name : `${name} Ext`,
          data,
          weight: w as 400 | 600 | 700,
          style: "normal",
        });
        ot[`${name}-${w}`]?.push(
          opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)),
        );
      }
    }
  }
  cached = { satori, ot };
  return cached;
}

export const FAM = { display: "Fraunces, Fraunces Ext", sans: "Manrope, Manrope Ext" } as const;
