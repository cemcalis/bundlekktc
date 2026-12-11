#!/usr/bin/env node
import { spawnSync } from "node:child_process";
/**
 * Brand kit builder: ONE source (this file) -> every logo, icon, splash, favicon, social, email and print asset.
 *
 *   node scripts/build-brand-assets.mjs            full kit: design/brand/**, synced into web/mobile/api/shared, contact sheet
 *   node scripts/build-brand-assets.mjs --no-sync  design/brand/** only (no writes outside design/ and docs/design/logo/)
 *
 * The SYMBOL is name-independent geometry ("Nabiz Dalgasi": an island dome pierced by one sea swell that is also a pulse).
 * The WORDMARK is `brand.name` set in Fraunces 700 and converted to OUTLINES (no font needed at runtime, no name text in any SVG).
 * `pnpm rename-brand` therefore only has to change packages/shared/src/brand.ts and rerun this script.
 *
 * Name/tagline/domain come from packages/shared/src/brand.ts (regex on `name:`, `tagline_tr:`, `domain:`) with FALLBACK below.
 * Env overrides: ADA_BRAND_NAME, ADA_BRAND_TAGLINE, ADA_BRAND_DOMAIN, ADA_BRAND_OUT (write the whole kit somewhere else and skip sync).
 * Deps (root devDependencies): @resvg/resvg-js, opentype.js, @fontsource/fraunces, @fontsource/manrope, sharp (iOS opaque flatten).
 * Colors: packages/design-tokens/src/tokens.ts (Node >= 22.18 strips types natively). Rules: docs/BRAND.md.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { colors, palette } from "../packages/design-tokens/src/tokens.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.ADA_BRAND_OUT
  ? path.resolve(process.env.ADA_BRAND_OUT)
  : path.join(ROOT, "design/brand");
const SYNC = !process.argv.includes("--no-sync") && !process.env.ADA_BRAND_OUT;
const SHEETS = SYNC ? path.join(ROOT, "docs/design/logo") : path.join(OUT, "sheets");
const FALLBACK = { name: "Ada", tagline_tr: "Adanın nabzı, cebinde.", domain: "adahaber.example" };

// ------------------------------------------------------------------ deps + brand
const req = createRequire(
  process.env.ADA_BRAND_DEPS
    ? path.join(process.env.ADA_BRAND_DEPS, "package.json")
    : path.join(ROOT, "package.json"),
);
const { Resvg } = req("@resvg/resvg-js");
const opentype = req("opentype.js");

function readBrand() {
  const b = { ...FALLBACK };
  const f = path.join(ROOT, "packages/shared/src/brand.ts");
  if (fs.existsSync(f)) {
    const src = fs.readFileSync(f, "utf8");
    for (const k of Object.keys(b)) {
      const m = src.match(new RegExp(`${k}\\s*:\\s*["'\`]([^"'\`]+)["'\`]`));
      if (m) b[k] = m[1];
    }
  }
  if (process.env.ADA_BRAND_NAME) b.name = process.env.ADA_BRAND_NAME;
  if (process.env.ADA_BRAND_TAGLINE) b.tagline_tr = process.env.ADA_BRAND_TAGLINE;
  if (process.env.ADA_BRAND_DOMAIN) b.domain = process.env.ADA_BRAND_DOMAIN;
  return b;
}
const brand = readBrand();

// ------------------------------------------------------------------ fonts -> outlines (hand-tuned kerning on top of the font's GPOS kerning)
const fontFile = (pkg, id, weight, subset) =>
  path.join(req.resolve(`${pkg}/package.json`), "..", "files", `${id}-${subset}-${weight}-normal.woff`);
const loadFont = (pkg, id, weight) =>
  ["latin", "latin-ext"]
    .map((s) => fontFile(pkg, id, weight, s))
    .filter(fs.existsSync)
    .map((p) => {
      const b = fs.readFileSync(p);
      return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    });
const F = {
  display700: loadFont("@fontsource/fraunces", "fraunces", 700),
  display600: loadFont("@fontsource/fraunces", "fraunces", 600),
  sans600: loadFont("@fontsource/manrope", "manrope", 600),
  sans700: loadFont("@fontsource/manrope", "manrope", 700),
};
/** Optical corrections in 1/1000 em, added to the font's own kerning. Positive = looser. Hand-tuned on Fraunces 700 at display size. */
const PAIRS = {
  Ad: 8, // round bowl after the A apex: the font pair is slightly too tight at 700
  da: 4,
  aa: 0,
  Av: -10,
  Aw: -10,
  Ay: -10,
  AT: -20,
  AV: -14,
  AW: -10,
  AY: -20,
  Ta: -10,
  To: -10,
  Tr: -10,
  Ty: -10,
  Va: -8,
  Vo: -8,
  Wa: -8,
  Ya: -12,
  Yo: -12,
  LT: -30,
  LV: -30,
  LY: -30,
  Ly: -20,
  PA: -20,
  Pa: -6,
  KA: -6,
  Ke: -6,
  Ko: -6,
  Ku: -4,
  rv: 4,
  ry: 4,
  nn: 0,
  ı̇: 0,
};

/** Own serializer: opentype.js toPathData emitted NaN for some glyphs at non-zero x in the installed version. */
const num = (v) => String(Math.round(v * 100) / 100);
const pathData = (cmds) =>
  cmds
    .map((c) =>
      c.type === "Z"
        ? "Z"
        : c.type === "M" || c.type === "L"
          ? `${c.type}${num(c.x)} ${num(c.y)}`
          : c.type === "Q"
            ? `Q${num(c.x1)} ${num(c.y1)} ${num(c.x)} ${num(c.y)}`
            : `C${num(c.x1)} ${num(c.y1)} ${num(c.x2)} ${num(c.y2)} ${num(c.x)} ${num(c.y)}`,
    )
    .join("");

/** text -> { d, width, bbox, cap }. origin = baseline-left, y down. size in px (= em). */
function textPath(text, fonts, size, { tracking = 0, pairs = true } = {}) {
  const out = new opentype.Path();
  let x = 0;
  let prev = null;
  for (const ch of text) {
    const font = fonts.find((f) => f.charToGlyphIndex(ch) > 0) ?? fonts[0];
    const g = font.charToGlyph(ch);
    const scale = size / font.unitsPerEm;
    if (prev && prev.font === font) {
      const kv = font.getKerningValue(prev.g, g);
      if (Number.isFinite(kv)) x += kv * scale;
      if (pairs) x += (PAIRS[prev.ch + ch] ?? 0) * 0.001 * size;
    }
    out.commands.push(...g.getPath(x, 0, size).commands);
    x += g.advanceWidth * scale + tracking * size;
    prev = { font, g, ch };
  }
  const bb = out.getBoundingBox();
  const f0 = fonts[0];
  return {
    d: pathData(out.commands),
    width: x - tracking * size,
    bbox: bb,
    cap: ((f0.tables.os2?.sCapHeight ?? f0.unitsPerEm * 0.7) / f0.unitsPerEm) * size,
  };
}

// ------------------------------------------------------------------ the symbol (512-unit design space)
// Dome = the island. Wave = one sea swell that is also a heartbeat ("Adanin nabzi"); it pierces the dome with a constant gap.
const G = {
  dome: "M60 352C60 232 144 152 256 152C368 152 452 232 452 352Z",
  wave: "M48 424H160C196 424 200 296 236 296C272 296 272 480 308 480C340 480 340 424 372 424H464",
  regular: { t: 38, gap: 16, bbox: [29, 152, 454, 347] },
  small: { t: 58, gap: 22, bbox: [19, 152, 474, 357] }, // optical size for <= 32 px: heavier line, wider gap
};
const K = {
  sea600: palette.sea[600],
  sea700: palette.sea[700],
  sea950: palette.sea[950],
  amber400: palette.amber[400],
  amber500: palette.amber[500],
  ink: colors.light.text1,
  white: "#FFFFFF",
  black: "#000000",
};
// tones: [dome, wave]
const TONE = {
  dark: [K.white, K.amber400], // on sea / dark backgrounds
  light: [K.sea700, K.amber500], // on white backgrounds
  monoInk: [K.ink, K.ink],
  monoBlack: [K.black, K.black],
  monoWhite: [K.white, K.white],
};
let uid = 0;
/** Symbol group centred on (cx,cy), scale k (design unit -> px). tone = key of TONE or [dome, wave]. small = optical size. */
function sym({ cx, cy, k = 1, tone = "dark", small = false } = {}) {
  const v = small ? G.small : G.regular;
  const [bx, by, bw, bh] = v.bbox;
  const [dome, wave] = typeof tone === "string" ? TONE[tone] : tone;
  const id = `g${++uid}`;
  return (
    `<g transform="translate(${num(cx - k * (bx + bw / 2))} ${num(cy - k * (by + bh / 2))}) scale(${num(k)})">` +
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="560"><rect width="512" height="560" fill="#fff"/>` +
    `<path d="${G.wave}" fill="none" stroke="#000" stroke-width="${v.t + v.gap * 2}" stroke-linecap="round" stroke-linejoin="round"/></mask>` +
    `<path d="${G.dome}" fill="${dome}" mask="url(#${id})"/>` +
    `<path d="${G.wave}" fill="none" stroke="${wave}" stroke-width="${v.t}" stroke-linecap="round" stroke-linejoin="round"/></g>`
  );
}
const symW = G.regular.bbox[2];
const symH = G.regular.bbox[3];

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
const comment = "<!-- generated by scripts/build-brand-assets.mjs : do not edit -->";

// ------------------------------------------------------------------ wordmark + lockups
const WM = textPath(brand.name, F.display700, 100, { tracking: -0.012 });
const capK = WM.cap; // cap height at size 100
/** Wordmark path sized so its cap height = capH design units; baseline at (x, y). */
const wmG = (fill, x, y, capH) => {
  const s = capH / capK;
  return `<path transform="translate(${num(x)} ${num(y)}) scale(${num(s)})" d="${WM.d}" fill="${fill}"/>`;
};
const wmWidth = (capH) => (WM.width * capH) / capK;

// Horizontal lockup: symbol at scale 1 (bbox 454x339); wordmark baseline = the wave's baseline (y 424), cap height 0.6 * symbol height.
const LK = (() => {
  const capH = Math.round(symH * 0.6);
  const gap = 64;
  const padX = 0;
  const x0 = padX;
  const wmX = x0 + symW + gap;
  const baseY = 424 - G.regular.bbox[1]; // baseline in lockup coords (symbol top = 0)
  const descent = Math.max(0, WM.bbox.y2 * (capH / capK) - 0);
  const w = Math.ceil(wmX + wmWidth(capH) + padX);
  const h = Math.ceil(Math.max(symH, baseY + descent));
  return { capH, gap, wmX, baseY, w, h };
})();
function lockupH(tone, wordFill) {
  const cx = symW / 2;
  const cy = symH / 2;
  return svg(
    LK.w,
    LK.h,
    `${comment}${sym({ cx, cy, k: 1, tone })}${wmG(wordFill, LK.wmX - WM.bbox.x1 * (LK.capH / capK), LK.baseY, LK.capH)}`,
  );
}
// Stacked lockup: symbol centred above the wordmark.
const ST = (() => {
  const capH = Math.round(symH * 0.5);
  const ww = wmWidth(capH);
  const w = Math.ceil(Math.max(symW, ww) + 40);
  const gap = Math.round(symH * 0.3);
  const baseY = symH + gap + capH;
  const h = Math.ceil(baseY + WM.bbox.y2 * (capH / capK));
  return { capH, w, baseY, h, ww };
})();
function lockupS(tone, wordFill) {
  return svg(
    ST.w,
    ST.h,
    `${comment}${sym({ cx: ST.w / 2, cy: symH / 2, k: 1, tone })}${wmG(wordFill, (ST.w - ST.ww) / 2 - WM.bbox.x1 * (ST.capH / capK), ST.baseY, ST.capH)}`,
  );
}

// ------------------------------------------------------------------ writers
if (!process.env.ADA_BRAND_OUT) fs.rmSync(OUT, { recursive: true, force: true }); // generated dir: drop stale files from older kits
const written = [];
const mk = (...p) => fs.mkdirSync(path.join(OUT, ...p), { recursive: true });
for (const d of ["png", "email", "print", "ios", "android", "web", "social"]) mk(d);
const write = (name, content) => {
  fs.writeFileSync(path.join(OUT, name), content);
  written.push(name);
};
const renderPng = (svgStr, width, opts = {}) =>
  new Resvg(svgStr, {
    fitTo: { mode: "width", value: width },
    background: opts.background,
    font: { loadSystemFonts: false },
  })
    .render()
    .asPng();
const png = (name, svgStr, width, opts) => {
  fs.writeFileSync(path.join(OUT, name), renderPng(svgStr, width, opts));
  written.push(name);
};

// 1. Symbol files ------------------------------------------------------------
const symbolSvg = (tone, small = false, pad = 0) => {
  const [, , bw, bh] = (small ? G.small : G.regular).bbox;
  return svg(
    bw + pad * 2,
    bh + pad * 2,
    `${comment}${sym({ cx: (bw + pad * 2) / 2, cy: (bh + pad * 2) / 2, tone, small })}`,
  );
};
write("mark.svg", symbolSvg("dark")); // colour, for dark/sea backgrounds
write("mark-on-light.svg", symbolSvg("light"));
write("mark-mono-dark.svg", symbolSvg("monoInk")); // single colour, ink
write("mark-mono-light.svg", symbolSvg("monoWhite")); // reversed single colour
write("mark-small.svg", symbolSvg("dark", true)); // optical size for <= 32 px
const tileSvg = (size, { rx = 0.22, bg = K.sea600, tone = "dark", k = 0.97, small = false } = {}) => {
  const [, , bw] = (small ? G.small : G.regular).bbox;
  const kk = ((size * 0.62) / bw) * k;
  return svg(
    size,
    size,
    `${comment}<rect width="${size}" height="${size}" rx="${num(size * rx)}" fill="${bg}"/>${sym({ cx: size / 2, cy: size / 2 + size * 0.004, k: kk, tone, small })}`,
  );
};
write("mark-tile.svg", tileSvg(512));
png("png/mark-tile-512.png", tileSvg(512), 512);

// 2. Wordmark + lockups ------------------------------------------------------
const wmSvg = (fill) => {
  const capH = 200;
  const s = capH / capK;
  const w = Math.ceil((WM.bbox.x2 - WM.bbox.x1) * s);
  const top = WM.bbox.y1 * s;
  const h = Math.ceil((WM.bbox.y2 - WM.bbox.y1) * s);
  return svg(
    w,
    h,
    `${comment}<path transform="translate(${num(-WM.bbox.x1 * s)} ${num(-top)}) scale(${num(s)})" d="${WM.d}" fill="${fill}"/>`,
  );
};
write("wordmark-ink.svg", wmSvg(K.ink));
write("wordmark-white.svg", wmSvg(K.white));
write("lockup-horizontal.svg", lockupH("light", K.ink));
write("lockup-horizontal-on-dark.svg", lockupH("dark", K.white));
write("lockup-horizontal-mono-dark.svg", lockupH("monoInk", K.ink));
write("lockup-horizontal-mono-light.svg", lockupH("monoWhite", K.white));
write("lockup-stacked.svg", lockupS("light", K.ink));
write("lockup-stacked-on-dark.svg", lockupS("dark", K.white));
write("lockup-stacked-mono-dark.svg", lockupS("monoInk", K.ink));
write("lockup-stacked-mono-light.svg", lockupS("monoWhite", K.white));
png("png/lockup-horizontal@2x.png", lockupH("light", K.ink), LK.w * 2);
png("png/lockup-horizontal-on-dark@2x.png", lockupH("dark", K.white), LK.w * 2);
png("png/lockup-stacked@2x.png", lockupS("light", K.ink), ST.w * 2);

// 3. iOS ---------------------------------------------------------------------
// Master 1024: opaque flat sea, glyph ~60% wide, no gradient, no alpha. The OS applies the squircle mask.
const iosK = (1024 * 0.64) / symW;
const iosIcon = (bg, tone, kk = iosK, small = false) =>
  svg(
    1024,
    1024,
    `${comment}<rect width="1024" height="1024" fill="${bg}"/>${sym({ cx: 512, cy: 512 + 6, k: kk, tone, small })}`,
  );
write("ios/app-icon-1024.svg", iosIcon(K.sea600, "dark"));
write("ios/app-icon-dark-1024.svg", iosIcon(K.sea950, "dark"));
write("ios/app-icon-tinted-1024.svg", iosIcon(K.black, ["#FFFFFF", "#B8B8B8"]));
write("app-icon-1024.svg", iosIcon(K.sea600, "dark")); // legacy path
const flat = async (name, svgStr) => {
  // PNG without alpha: render, then flatten through sharp when available (App Store rejects alpha).
  const buf = renderPng(svgStr, 1024);
  let out = buf;
  try {
    const sharp = req("sharp");
    out = await sharp(buf).flatten({ background: K.black }).removeAlpha().png().toBuffer();
  } catch {
    /* rendered background is fully opaque anyway */
  }
  fs.writeFileSync(path.join(OUT, name), out);
  written.push(name);
};
await flat("png/app-icon-1024.png", iosIcon(K.sea600, "dark"));
await flat("png/app-icon-dark-1024.png", iosIcon(K.sea950, "dark"));
await flat("png/app-icon-tinted-1024.png", iosIcon(K.black, ["#FFFFFF", "#B8B8B8"]));
// iOS 26 layered source: flat background + transparent foreground (glass is applied by the system). Icon Composer package + PNG layers.
const fgLayer = svg(1024, 1024, `${comment}${sym({ cx: 512, cy: 512 + 6, k: iosK, tone: "dark" })}`);
png("ios/layer-foreground-1024.png", fgLayer, 1024);
await flat(
  "ios/layer-background-1024.png",
  svg(1024, 1024, `<rect width="1024" height="1024" fill="${K.sea600}"/>`),
);
const srgb = (hex) =>
  `srgb:${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(5)).join(",")},1.00000`;
const iconDir = path.join(OUT, "ios/AppIcon.icon");
fs.mkdirSync(path.join(iconDir, "Assets"), { recursive: true });
fs.copyFileSync(path.join(OUT, "ios/layer-foreground-1024.png"), path.join(iconDir, "Assets/foreground.png"));
fs.writeFileSync(
  path.join(iconDir, "icon.json"),
  `${JSON.stringify(
    {
      fill: { solid: srgb(K.sea600) },
      groups: [
        {
          layers: [{ "image-name": "foreground.png", name: "foreground", glass: true }],
          shadow: { kind: "neutral", opacity: 0.5 },
          translucency: { enabled: true, value: 0.5 },
        },
      ],
      "supported-platforms": { circles: ["watchOS"], squares: "shared" },
    },
    null,
    2,
  )}\n`,
);
written.push("ios/AppIcon.icon/icon.json", "ios/AppIcon.icon/Assets/foreground.png");

// 4. Android -----------------------------------------------------------------
// Adaptive canvas 1024 = 108 dp; guaranteed-visible circle = 66 dp (626 px). Glyph bbox diagonal kept inside it.
const adK = 1.06;
const adFg = svg(1024, 1024, `${comment}${sym({ cx: 512, cy: 512 + 6, k: adK, tone: "dark" })}`);
const adBg = svg(1024, 1024, `${comment}<rect width="1024" height="1024" fill="${K.sea600}"/>`);
const adMono = svg(1024, 1024, `${comment}${sym({ cx: 512, cy: 512 + 6, k: adK, tone: "monoWhite" })}`);
write("android/adaptive-foreground.svg", adFg);
write("android/adaptive-background.svg", adBg);
write("android/adaptive-monochrome.svg", adMono);
png("png/android-adaptive-foreground-1024.png", adFg, 1024);
png("png/android-adaptive-background-1024.png", adBg, 1024);
png("png/android-adaptive-monochrome-1024.png", adMono, 1024);
// Notification small icon: white glyph on transparent, 96 px (xxxhdpi 24 dp), heavy optical size.
const notif = svg(
  96,
  96,
  `${comment}${sym({ cx: 48, cy: 48 + 1, k: 84 / G.small.bbox[2], tone: "monoWhite", small: true })}`,
);
write("android/notification-icon.svg", notif);
png("png/notification-icon-96.png", notif, 96);
// Play Store hi-res icon 512 (opaque square, store applies its own mask)
const play = svg(
  512,
  512,
  `${comment}<rect width="512" height="512" fill="${K.sea600}"/>${sym({ cx: 256, cy: 259, k: (512 * 0.56) / symW, tone: "dark" })}`,
);
png("android/play-store-512.png", play, 512);

// 5. Web ---------------------------------------------------------------------
const fav = tileSvg(64, { rx: 0.22, small: true, k: 1.3 });
write("favicon.svg", fav);
for (const n of [16, 32, 48]) png(`png/favicon-${n}.png`, tileSvg(n, { rx: 0.2, small: true, k: 1.36 }), n);
png("png/apple-touch-icon-180.png", iosIcon(K.sea600, "dark"), 180);
png("png/icon-192.png", tileSvg(192), 192);
png("png/icon-512.png", tileSvg(512), 512);
// Maskable (PWA): full bleed, glyph inside the central 80% circle (safe zone radius 0.4 of the canvas)
const maskable = svg(
  512,
  512,
  `${comment}<rect width="512" height="512" fill="${K.sea600}"/>${sym({ cx: 256, cy: 259, k: (512 * 0.5) / symW, tone: "dark" })}`,
);
write("web/maskable-icon.svg", maskable);
png("png/maskable-512.png", maskable, 512);
png("png/maskable-192.png", maskable, 192);
// favicon.ico (PNG payloads: 16, 32, 48)
{
  const sizes = [16, 32, 48];
  const imgs = sizes.map((n) => fs.readFileSync(path.join(OUT, `png/favicon-${n}.png`)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let off = head.length;
  sizes.forEach((n, i) => {
    const o = 6 + i * 16;
    head.writeUInt8(n, o);
    head.writeUInt8(n, o + 1);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(imgs[i].length, o + 8);
    head.writeUInt32LE(off, o + 12);
    off += imgs[i].length;
  });
  fs.writeFileSync(path.join(OUT, "favicon.ico"), Buffer.concat([head, ...imgs]));
  written.push("favicon.ico");
}
// Splash: glyph only, transparent (Expo sets the background colour from tokens). Light uses the on-light tone.
const splashDark = svg(1024, 1024, `${comment}${sym({ cx: 512, cy: 518, k: 1.28, tone: "dark" })}`);
const splashLight = svg(1024, 1024, `${comment}${sym({ cx: 512, cy: 518, k: 1.28, tone: "light" })}`);
write("splash-mark-on-dark.svg", splashDark);
write("splash-mark-on-light.svg", splashLight);
png("png/splash-mark-on-dark-1024.png", splashDark, 1024);
png("png/splash-mark-on-light-1024.png", splashLight, 1024);

// 6. OG / social slots -------------------------------------------------------
const tagLines = (() => {
  const words = brand.tagline_tr.split(" ");
  if (words.length < 2) return [brand.tagline_tr, ""];
  let best = [brand.tagline_tr, ""];
  let diff = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const d = Math.abs(a.length - b.length);
    if (d < diff) {
      diff = d;
      best = [a, b];
    }
  }
  return best;
})();
const ogSvg = (() => {
  const W = 1200;
  const H = 630;
  const t1 = textPath(tagLines[0], F.display600, 82, { tracking: -0.01 });
  const t2 = textPath(tagLines[1] || " ", F.display600, 82, { tracking: -0.01 });
  const dom = textPath(brand.domain, F.sans600, 26, { tracking: 0.02 });
  const lkK = 0.3; // lockup scale
  const lockInner = lockupH("dark", K.white).replace(/<\/?svg[^>]*>|<!--.*?-->/g, "");
  return svg(
    W,
    H,
    `${comment}<rect width="${W}" height="${H}" fill="${K.sea950}"/>` +
      `<g transform="translate(${num(72)} ${num(68)}) scale(${lkK})">${lockInner}</g>` +
      `<path transform="translate(72 ${num(330 - t1.bbox.y1)})" d="${t1.d}" fill="${K.white}"/>` +
      `<path transform="translate(72 ${num(330 + 104 - t2.bbox.y1)})" d="${t2.d}" fill="${K.amber400}"/>` +
      `<path transform="translate(72 ${num(H - 60 - dom.bbox.y1)})" d="${dom.d}" fill="${palette.sea[200]}"/>` +
      `${sym({ cx: 985, cy: 330, k: 0.78, tone: "dark" })}`,
  );
})();
write("social/og-default.svg", ogSvg);
png("png/og-default-1200x630.png", ogSvg, 1200);
const avatar = (size) =>
  svg(
    size,
    size,
    `${comment}<rect width="${size}" height="${size}" fill="${K.sea600}"/>${sym({ cx: size / 2, cy: size / 2 + size * 0.005, k: (size * 0.58) / symW, tone: "dark" })}`,
  );
write("social/avatar-1080.svg", avatar(1080));
png("png/social-avatar-1080.png", avatar(1080), 1080);
write("social/whatsapp-channel-640.svg", avatar(640));
png("png/whatsapp-channel-640.png", avatar(640), 640);
{
  const W = 1640;
  const H = 624;
  const tag = textPath(brand.tagline_tr, F.display600, 58, { tracking: -0.005 });
  const k = 0.5;
  const lw = LK.w * k;
  const x0 = (W - lw) / 2;
  const inner = lockupH("dark", K.white).replace(/<\/?svg[^>]*>|<!--.*?-->/g, "");
  write(
    "social/facebook-cover-1640x624.svg",
    svg(
      W,
      H,
      `${comment}<rect width="${W}" height="${H}" fill="${K.sea950}"/><g transform="translate(${num(x0)} ${num(170)}) scale(${k})">${inner}</g><path transform="translate(${num((W - tag.width) / 2)} ${num(170 + LK.h * k + 90 - tag.bbox.y1)})" d="${tag.d}" fill="${K.amber400}"/>`,
    ),
  );
  png(
    "png/social-facebook-cover-1640x624.png",
    fs.readFileSync(path.join(OUT, "social/facebook-cover-1640x624.svg"), "utf8"),
    W,
  );
}

// 7. Email + print -----------------------------------------------------------
png("email/logo-light@2x.png", lockupH("light", K.ink), 480); // 240 px wide in HTML
png("email/logo-dark@2x.png", lockupH("dark", K.white), 480); // for dark-mode clients (swap via prefers-color-scheme)
png("email/mark-96.png", symbolSvg("light", true, 20), 96);
write("print/lockup-1color-black.svg", lockupH("monoBlack", K.black));
write("print/lockup-1color-white.svg", lockupH("monoWhite", K.white));
write("print/mark-1color-black.svg", symbolSvg("monoBlack"));
write("print/mark-1color-white.svg", symbolSvg("monoWhite"));

// ------------------------------------------------------------------ generated TS definition (no hex, no name text)
const tsDef = `// generated by scripts/build-brand-assets.mjs : do not edit (run \`node scripts/build-brand-assets.mjs\` or \`pnpm rename-brand\`).
// Logo geometry for the in-app Logo components. Symbol = name-independent; wordmark = outlined from the brand name.
// Colors are NOT defined here: components take them from design tokens (dome = brandSoftText, wave = accent, wordmark = text1).
export const brandLogo = {
  symbol: {
    dome: ${JSON.stringify(G.dome)},
    wave: ${JSON.stringify(G.wave)},
    regular: { stroke: ${G.regular.t}, gap: ${G.regular.gap}, bbox: ${JSON.stringify(G.regular.bbox)} },
    small: { stroke: ${G.small.t}, gap: ${G.small.gap}, bbox: ${JSON.stringify(G.small.bbox)} },
  },
  wordmark: {
    d: ${JSON.stringify(WM.d)},
    size: 100,
    capHeight: ${num(capK)},
    width: ${num(WM.width)},
    bbox: ${JSON.stringify([WM.bbox.x1, WM.bbox.y1, WM.bbox.x2, WM.bbox.y2].map((v) => Math.round(v * 100) / 100))},
  },
  lockup: {
    width: ${LK.w},
    height: ${LK.h},
    gap: ${LK.gap},
    capHeight: ${LK.capH},
    baseline: ${num(LK.baseY)},
    wordmarkX: ${num(LK.wmX)},
  },
} as const;

export type BrandLogoLayout = {
  width: number;
  height: number;
  /** translate applied to the symbol group (design space -> lockup space) */
  symbolX: number;
  symbolY: number;
  wordmark: { x: number; y: number; scale: number };
};

/** Lockup placement shared by the web and native Logo components (same maths as scripts/build-brand-assets.mjs). */
export function brandLogoLayout(stacked = false): BrandLogoLayout {
  const { symbol: S, wordmark: W, lockup: L } = brandLogo;
  const [bx, by, bw, bh] = S.regular.bbox;
  const cap = stacked ? Math.round(bh * 0.5) : L.capHeight;
  const k = cap / W.capHeight;
  if (!stacked) {
    return {
      width: L.width,
      height: L.height,
      symbolX: -bx,
      symbolY: -by,
      wordmark: { x: L.wordmarkX - W.bbox[0] * k, y: L.baseline, scale: k },
    };
  }
  const ww = W.width * k;
  const width = Math.ceil(Math.max(bw, ww) + 40);
  const base = bh + Math.round(bh * 0.3) + cap;
  return {
    width,
    height: Math.ceil(base + W.bbox[3] * k),
    symbolX: (width - bw) / 2 - bx,
    symbolY: -by,
    wordmark: { x: (width - ww) / 2 - W.bbox[0] * k, y: base, scale: k },
  };
}
`;

// ------------------------------------------------------------------ social data (satori cards)
const socialMeta = { tile: "mark-tile.svg", lockupAspect: LK.w / LK.h, stackedAspect: ST.w / ST.h };
write("social/lockup-ink.svg", lockupH("light", K.ink));
write("social/lockup-white.svg", lockupH("dark", K.white));
write("social/meta.json", `${JSON.stringify(socialMeta, null, 2)}\n`);

// ------------------------------------------------------------------ proof sheets (contact sheet + size ladder) -> docs/design/logo
fs.mkdirSync(SHEETS, { recursive: true });
function contactSheet() {
  const W = 1600;
  const H = 1230;
  const lab = (t, x, y, size = 22, fill = K.ink) => {
    const p = textPath(t, F.sans600, size, { pairs: false });
    return `<path transform="translate(${x} ${y})" d="${p.d}" fill="${fill}"/>`;
  };
  const nested = (inner, x, y, w, h, clip = 0) =>
    `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${clip ? `<clipPath id="c${++uid}"><rect width="${w}" height="${h}" rx="${clip}"/></clipPath><g clip-path="url(#c${uid})">` : "<g>"}${inner}</g></svg>`;
  const ico = (px, x, y, o = {}) => {
    const small = px <= 32;
    const body = tileSvg(512, { rx: 0, small, k: small ? 1.3 : 1, ...o }).replace(
      /<\/?svg[^>]*>|<!--.*?-->/g,
      "",
    );
    return `<svg x="${x}" y="${y}" width="${px}" height="${px}" viewBox="0 0 512 512"><clipPath id="r${++uid}"><rect width="512" height="512" rx="${Math.round(512 * 0.2237)}"/></clipPath><g clip-path="url(#r${uid})">${body}</g></svg>`;
  };
  const symAt = (x, y, w, tone, small = false) => {
    const [, , bw, bh] = (small ? G.small : G.regular).bbox;
    const body = sym({ cx: bw / 2, cy: bh / 2, tone, small });
    return `<svg x="${x}" y="${y}" width="${w}" height="${(w * bh) / bw}" viewBox="0 0 ${bw} ${bh}">${body}</svg>`;
  };
  let o = `<rect width="${W}" height="${H}" fill="${colors.light.bg}"/>`;
  o += lab(`${brand.name} brand kit: contact sheet`, 48, 70, 34);
  o += lab("iOS home screen sizes (squircle mask)", 48, 130);
  let x = 48;
  for (const px of [1024 / 8, 120, 87, 60, 40, 29]) {
    o += ico(px, x, 160 + (128 - px));
    o += lab(`${px === 128 ? 1024 : px}`, x, 320, 16, K.sea700);
    x += px + 36;
  }
  o += lab("favicon 16 / 32 / 48 + 16 px at 8x", 640, 130);
  x = 640;
  for (const px of [16, 32, 48]) {
    o += ico(px, x, 160 + (48 - px));
    x += px + 28;
  }
  const f16 = fs.readFileSync(path.join(OUT, "png/favicon-16.png")).toString("base64");
  o += `<image x="640" y="224" width="128" height="128" image-rendering="optimizeSpeed" href="data:image/png;base64,${f16}"/>`;
  const f32 = fs.readFileSync(path.join(OUT, "png/favicon-32.png")).toString("base64");
  o += `<image x="780" y="224" width="128" height="128" image-rendering="optimizeSpeed" href="data:image/png;base64,${f32}"/>`;
  // dark / tinted / light variants on a dark wallpaper
  o += `<rect x="940" y="150" width="612" height="210" rx="28" fill="${palette.sea[800]}"/>`;
  o += lab("dark / tinted / light variants", 964, 190, 16, palette.sea[200]);
  x = 964;
  for (const bg of [K.sea950, K.black, K.sea600]) {
    const tone = bg === K.black ? ["#FFFFFF", "#B8B8B8"] : "dark";
    o += `<svg x="${x}" y="212" width="112" height="112" viewBox="0 0 512 512"><clipPath id="d${++uid}"><rect width="512" height="512" rx="115"/></clipPath><g clip-path="url(#d${uid})">${tileSvg(512, { rx: 0, bg, tone }).replace(/<\/?svg[^>]*>|<!--.*?-->/g, "")}</g></svg>`;
    x += 112 + 36;
  }
  // mono + backgrounds row
  o += lab("single colour / reversed", 48, 410);
  const panels = [
    [48, K.white, "monoInk"],
    [248, K.sea600, "monoWhite"],
    [448, K.black, "monoWhite"],
    [648, K.white, "light"],
    [848, K.sea950, "dark"],
  ];
  for (const [px, bg, tone] of panels) {
    o += `<rect x="${px}" y="430" width="180" height="140" rx="16" fill="${bg}" stroke="${palette.neutral[300]}"/>${symAt(px + 40, 470, 100, tone)}`;
  }
  // photo backgrounds
  o += lab("on photos (use mono + scrim, never the colour mark on busy areas)", 48, 620);
  const photo = (x0, id, c1, c2, seed) =>
    `<svg x="${x0}" y="640" width="360" height="200" viewBox="0 0 360 200"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${palette.neutral[300]}"/></linearGradient><filter id="${id}n"><feTurbulence type="fractalNoise" baseFrequency=".035 .06" numOctaves="4" seed="${seed}"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.1 -.2"/></filter></defs><rect width="360" height="200" fill="url(#${id})"/><rect width="360" height="200" filter="url(#${id}n)" opacity=".55"/></svg>`;
  o += photo(48, "p1", palette.sea[300], palette.sea[700], 3);
  o += photo(428, "p2", palette.amber[300], palette.terracotta?.[500] ?? palette.amber[600], 9);
  o += photo(808, "p3", palette.neutral[600], palette.sea[900], 21);
  o += `<g>${symAt(88, 700, 120, "dark")}</g><g>${symAt(468, 700, 120, "monoWhite")}</g><g>${symAt(848, 700, 120, "monoWhite")}</g>`;
  o += `<rect x="1188" y="640" width="360" height="200" fill="${K.sea950}" rx="12"/>`;
  o += `<g>${nested(lockupH("dark", K.white).replace(/<\/?svg[^>]*>|<!--.*?-->/g, ""), 1218, 700, LK.w, LK.h).replace(/width="\d+" height="\d+" viewBox="[^"]+"/, `width="300" height="${Math.round((300 * LK.h) / LK.w)}" viewBox="0 0 ${LK.w} ${LK.h}"`)}</g>`;
  // lockups
  o += lab("lockups: light / dark", 48, 890);
  const lk = (tone, wf, bg, x0, y0, w0) =>
    `<rect x="${x0}" y="${y0}" width="${w0}" height="120" rx="16" fill="${bg}" stroke="${palette.neutral[300]}"/><svg x="${x0 + 28}" y="${y0 + 24}" width="${w0 - 56}" height="72" viewBox="0 0 ${LK.w} ${LK.h}">${lockupH(tone, wf).replace(/<\/?svg[^>]*>|<!--.*?-->/g, "")}</svg>`;
  o += lk("light", K.ink, K.white, 48, 910, 380);
  o += lk("dark", K.white, K.sea950, 448, 910, 380);
  o += lk("monoInk", K.ink, palette.neutral[100], 848, 910, 380);
  // stacked
  o += `<rect x="1248" y="910" width="300" height="290" rx="16" fill="${K.white}" stroke="${palette.neutral[300]}"/><svg x="1298" y="934" width="200" height="${Math.round((200 * ST.h) / ST.w)}" viewBox="0 0 ${ST.w} ${ST.h}">${lockupS("light", K.ink).replace(/<\/?svg[^>]*>|<!--.*?-->/g, "")}</svg>`;
  return svg(W, H, o);
}
const sheetSvg = contactSheet();
fs.writeFileSync(path.join(SHEETS, "contact-sheet.png"), renderPng(sheetSvg, 1600));
fs.writeFileSync(path.join(SHEETS, "contact-sheet.svg"), sheetSvg);
written.push("(sheets) contact-sheet.png");

// README of the output dir
fs.writeFileSync(
  path.join(OUT, "README.md"),
  `# Brand assets (generated)\n\nRun \`node scripts/build-brand-assets.mjs\` (or \`pnpm rename-brand\`). Name/tagline/domain come from packages/shared/src/brand.ts (currently: ${brand.name} / ${brand.tagline_tr} / ${brand.domain}).\nSymbol = name-independent; wordmarks are outlined from the name, so SVGs contain no live text. Usage rules: docs/BRAND.md.\n\n${written.map((w) => `- ${w}`).join("\n")}\n`,
);

// ------------------------------------------------------------------ sync into the apps (only when the destination folder exists)
if (SYNC) {
  const cp = (from, to) => {
    const dst = path.join(ROOT, to);
    const [a, b] = to.split("/");
    if (!fs.existsSync(path.join(ROOT, a, b))) return;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(OUT, from), dst);
    synced.push(to);
  };
  const synced = [];
  // web
  cp("favicon.svg", "apps/web/public/favicon.svg");
  cp("favicon.ico", "apps/web/public/favicon.ico");
  cp("png/favicon-32.png", "apps/web/public/favicon-32.png");
  cp("png/apple-touch-icon-180.png", "apps/web/public/apple-touch-icon.png");
  cp("png/icon-192.png", "apps/web/public/icon-192.png");
  cp("png/icon-512.png", "apps/web/public/icon-512.png");
  cp("png/maskable-192.png", "apps/web/public/maskable-192.png");
  cp("png/maskable-512.png", "apps/web/public/maskable-512.png");
  cp("lockup-horizontal.svg", "apps/web/public/brand/lockup.svg");
  cp("lockup-horizontal-on-dark.svg", "apps/web/public/brand/lockup-on-dark.svg");
  cp("mark.svg", "apps/web/public/brand/mark.svg");
  cp("mark-on-light.svg", "apps/web/public/brand/mark-on-light.svg");
  cp("png/icon-512.png", "apps/web/public/brand/logo.png"); // JSON-LD Organization logo (apps/api seo/jsonld.ts LOGO_PATH)
  cp("png/og-default-1200x630.png", "apps/web/public/og-default.png"); // JSON-LD / OG fallback (OG_DEFAULT_PATH)
  // mobile
  cp("png/app-icon-1024.png", "apps/mobile/assets/images/icon.png");
  cp("png/app-icon-dark-1024.png", "apps/mobile/assets/images/icon-dark.png");
  cp("png/app-icon-tinted-1024.png", "apps/mobile/assets/images/icon-tinted.png");
  cp("png/android-adaptive-foreground-1024.png", "apps/mobile/assets/images/adaptive-foreground.png");
  cp("png/android-adaptive-background-1024.png", "apps/mobile/assets/images/adaptive-background.png");
  cp("png/android-adaptive-monochrome-1024.png", "apps/mobile/assets/images/adaptive-monochrome.png");
  cp("png/notification-icon-96.png", "apps/mobile/assets/images/notification-icon.png");
  cp("png/favicon-48.png", "apps/mobile/assets/images/favicon.png");
  cp("png/splash-mark-on-light-1024.png", "apps/mobile/assets/images/splash-light.png");
  cp("png/splash-mark-on-dark-1024.png", "apps/mobile/assets/images/splash-dark.png");
  cp("ios/AppIcon.icon/icon.json", "apps/mobile/assets/brand/AppIcon.icon/icon.json");
  cp("ios/AppIcon.icon/Assets/foreground.png", "apps/mobile/assets/brand/AppIcon.icon/Assets/foreground.png");
  // api social cards (satori) + shared geometry
  cp("mark-tile.svg", "apps/api/data/social/mark-tile.svg");
  cp("social/lockup-ink.svg", "apps/api/data/social/lockup-ink.svg");
  cp("social/lockup-white.svg", "apps/api/data/social/lockup-white.svg");
  cp("social/meta.json", "apps/api/data/social/brand-meta.json");
  if (fs.existsSync(path.join(ROOT, "packages/shared/src"))) {
    const tsFile = path.join(ROOT, "packages/shared/src/brand-logo.ts");
    fs.writeFileSync(tsFile, tsDef);
    try {
      // keep `biome check .` green on the generated file (formatting only)
      spawnSync(path.join(ROOT, "node_modules/.bin/biome"), ["format", "--write", tsFile], {
        cwd: ROOT,
        stdio: "ignore",
      });
    } catch {
      /* biome not installed: file is still valid TS */
    }
    synced.push("packages/shared/src/brand-logo.ts");
  }
  console.log(`synced ${synced.length} files`);
}
console.log(`brand: ${brand.name} | ${written.length} files written to ${path.relative(ROOT, OUT) || OUT}`);
