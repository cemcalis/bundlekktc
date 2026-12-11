// Writes tools/blender/palette.json from the brand geometry (packages/shared/src/brand-logo.ts) and the
// design tokens (accent). The 3D look is pure white / pure black + the brand accent (amber).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const logo = readFileSync(join(root, "packages/shared/src/brand-logo.ts"), "utf8");
const tok = readFileSync(join(root, "packages/design-tokens/src/tokens.ts"), "utf8");
const pick = (re, src) => src.match(re)?.[1];
const accents = [...tok.matchAll(/accent: "(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1]);
const out = {
  logo: { dome: pick(/dome: "([^"]+)"/, logo), wave: pick(/wave: "([^"]+)"/, logo) },
  accent: { light: accents[0], dark: accents[1] },
  white: "#FFFFFF",
  black: "#000000",
};
writeFileSync(join(root, "tools/blender/palette.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(out);
