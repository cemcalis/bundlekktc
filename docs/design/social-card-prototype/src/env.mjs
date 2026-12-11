// Shared setup: tokens, brand, fonts. Tokens come from @ada/tokens source (Node >= 22.18 strips TS types natively).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = process.env.ADA_ROOT || path.resolve(here, '../../../..');
const req = createRequire(path.join(process.env.ADA_CARD_DEPS || path.resolve(here, '..'), 'package.json'));
export const require = req;
const satoriMod = await import(pathToFileURL(req.resolve('satori')).href);
export const satori = satoriMod.default?.default ?? satoriMod.default ?? satoriMod;

const tokensPath = process.env.ADA_TOKENS || path.join(ROOT, 'packages/design-tokens/src/tokens.ts');
export const T = await import(pathToFileURL(tokensPath).href);

// brand: packages/shared/src/brand.ts when present, else defaults. Never hard-code the name in templates: use `brand`.
export const brand = { name: 'Ada', tagline: 'Adanın nabzı, cebinde.', domain: 'adahaber.example' };
const bf = path.join(ROOT, 'packages/shared/src/brand.ts');
if (fs.existsSync(bf)) { const src = fs.readFileSync(bf, 'utf8'); for (const k of Object.keys(brand)) { const m = src.match(new RegExp(`${k}\\s*:\\s*['"\`]([^'"\`]+)['"\`]`)); if (m) brand[k] = m[1]; } }
if (process.env.ADA_BRAND_NAME) brand.name = process.env.ADA_BRAND_NAME;

// fonts: @fontsource static WOFF. satori cannot fall back between same-name fonts, so the latin-ext subset
// (İ ğ Ğ ş Ş ₺ ...) is registered as "<Family> Ext" and referenced through a font-family fallback list.
const FILES = (pkg, id, w, s) => path.join(path.dirname(req.resolve(`${pkg}/package.json`)), 'files', `${id}-${s}-${w}-normal.woff`);
const SPEC = [['@fontsource/fraunces', 'fraunces', 'Fraunces', [600, 700]], ['@fontsource/manrope', 'manrope', 'Manrope', [400, 600, 700]]];
export const satoriFonts = [];
export const otFonts = {}; // `${family}-${weight}` -> [latin, latin-ext] opentype fonts (for text measurement)
const opentype = req('opentype.js');
for (const [pkg, id, name, weights] of SPEC) for (const w of weights) {
  otFonts[`${name}-${w}`] = [];
  for (const s of ['latin', 'latin-ext']) {
    const data = fs.readFileSync(FILES(pkg, id, w, s));
    satoriFonts.push({ name: s === 'latin' ? name : `${name} Ext`, data, weight: w, style: 'normal' });
    otFonts[`${name}-${w}`].push(opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
  }
}
export const FAM = { display: 'Fraunces, Fraunces Ext', sans: 'Manrope, Manrope Ext' };
