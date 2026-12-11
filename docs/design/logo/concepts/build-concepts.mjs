#!/usr/bin/env node
/**
 * Builds the four logo concept sheets (concept-1..4 .svg/.png + overview.png) that were explored before the final
 * mark was chosen. Self-contained on purpose (the shipped geometry lives in scripts/build-brand-assets.mjs).
 *   node docs/design/logo/concepts/build-concepts.mjs
 * Text is outlined (Manrope via opentype.js), so the SVG sheets need no fonts.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { colors, palette } from "../../../../packages/design-tokens/src/tokens.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../../..");
const req = createRequire(path.join(ROOT, "package.json"));
const { Resvg } = req("@resvg/resvg-js");
const opentype = req("opentype.js");
const fontPath = (w) => path.join(req.resolve("@fontsource/manrope/package.json"), "..", "files", `manrope-latin-${w}-normal.woff`);
const load = (w) => {
  const b = fs.readFileSync(fontPath(w));
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const f600 = load(600);
const f700 = load(700);
const r2 = (v) => String(Math.round(v * 100) / 100);
/** Own path serializer (opentype.js toPathData emits NaN for some glyphs in the installed version). */
const text = (t, x, y, size, fill, font = f600) => {
  const cmds = font.getPath(t, x, y, size).commands;
  const d = cmds
    .map((c) => (c.type === "Z" ? "Z" : c.type === "M" || c.type === "L" ? `${c.type}${r2(c.x)} ${r2(c.y)}` : c.type === "Q" ? `Q${r2(c.x1)} ${r2(c.y1)} ${r2(c.x)} ${r2(c.y)}` : `C${r2(c.x1)} ${r2(c.y1)} ${r2(c.x2)} ${r2(c.y2)} ${r2(c.x)} ${r2(c.y)}`))
    .join("");
  return `<path d="${d}" fill="${fill}"/>`;
};
const wrap = (t, n) => {
  const out = [];
  let line = "";
  for (const w of t.split(" ")) {
    if ((line + w).length > n) {
      out.push(line.trim());
      line = "";
    }
    line += `${w} `;
  }
  out.push(line.trim());
  return out;
};
const SEA = palette.sea[600];
const SEA_D = palette.sea[950];
const SAND = palette.sand[50];
const AMB = palette.amber[400];
const AMB_L = palette.amber[500];
const INK = colors.light.text1;
let uid = 0;

// ---- concept 1: contour rings of an abstract island (polar shape, nested offsets)
const deg = Math.PI / 180;
const rad = (th) => {
  const w = ((th + 22 * deg + Math.PI * 3) % (2 * Math.PI)) - Math.PI;
  return 1 + 0.1 * Math.cos(2 * th) + 0.62 * Math.exp(-((w / 0.22) ** 2)) + 0.07 * Math.cos(th - Math.PI);
};
const smooth = (p) => {
  const n = p.length;
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [p[(i - 1 + n) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]];
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `${d}Z`;
};
const ring = (s) =>
  smooth(Array.from({ length: 180 }, (_, i) => {
    const th = (i / 180) * 2 * Math.PI - Math.PI;
    return [Math.cos(th) * rad(th) * s, Math.sin(th) * rad(th) * s * 0.78];
  }));
const c1 = (fg, mono) =>
  `<g transform="translate(236 290)"><path d="${ring(61)}" fill="${fg}"/><path d="${ring(105)}" fill="none" stroke="${fg}" stroke-width="26" stroke-opacity="${mono ? 1 : 0.85}"/><path d="${ring(150)}" fill="none" stroke="${fg}" stroke-width="26" stroke-opacity="${mono ? 1 : 0.55}"/></g>`;

// ---- concept 2: rounded-polygon island silhouette with a pulse cut
function rpoly(v, rr) {
  const n = v.length;
  const o = v.map((p, i) => {
    const p0 = v[(i - 1 + n) % n];
    const p1 = v[(i + 1) % n];
    const a = [p0[0] - p[0], p0[1] - p[1]];
    const b = [p1[0] - p[0], p1[1] - p[1]];
    const la = Math.hypot(...a);
    const lb = Math.hypot(...b);
    const ang = Math.acos((a[0] * b[0] + a[1] * b[1]) / (la * lb));
    const t = Math.min(rr[i] / Math.tan(ang / 2), la * 0.5, lb * 0.5);
    return { s: [p[0] + (a[0] / la) * t, p[1] + (a[1] / la) * t], e: [p[0] + (b[0] / lb) * t, p[1] + (b[1] / lb) * t], p };
  });
  let d = `M${o[0].s[0].toFixed(1)} ${o[0].s[1].toFixed(1)}`;
  o.forEach((c, i) => {
    if (i) d += `L${c.s[0].toFixed(1)} ${c.s[1].toFixed(1)}`;
    d += `Q${c.p[0].toFixed(1)} ${c.p[1].toFixed(1)} ${c.e[0].toFixed(1)} ${c.e[1].toFixed(1)}`;
  });
  return `${d}Z`;
}
const isl = rpoly(
  [[66, 300], [96, 236], [190, 206], [296, 214], [392, 176], [470, 128], [484, 150], [420, 226], [352, 300], [300, 362], [170, 376], [92, 350]],
  [60, 70, 80, 60, 50, 10, 12, 40, 60, 80, 80, 70],
);
const c2 = (fg, bg) => {
  const id = `m2${++uid}`;
  return `<mask id="${id}"><rect width="512" height="512" fill="#fff"/><path d="M40 316H128L168 252L214 354L252 296H316" fill="none" stroke="#000" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/></mask><path d="${isl}" fill="${fg}" mask="url(#${id})"/>`;
};

// ---- concept 3: sun-over-water circle (dome + three text-line waves)
const c3 = (fg) => {
  const cx = 256;
  const cy = 256;
  const r = 210;
  const base = 282;
  let s = `<clipPath id="t3"><rect width="512" height="${base}"/></clipPath><circle cx="${cx}" cy="${cy}" r="${r}" clip-path="url(#t3)"/>`;
  let y = base + 20;
  for (let i = 0; i < 3; i++) {
    const far = y + 36 - cy;
    const half = Math.sqrt(Math.max(0, r * r - far * far)) - 6;
    if (half > 20) s += `<rect x="${cx - half}" y="${y}" width="${half * 2}" height="36" rx="18"/>`;
    y += 56;
  }
  return `<g fill="${fg}">${s}</g>`;
};

// ---- concept 4 (CHOSEN): dome pierced by one sea swell that is also a pulse
const DOME = "M60 352C60 232 144 152 256 152C368 152 452 232 452 352Z";
const WAVE = "M48 424H160C196 424 200 296 236 296C272 296 272 480 308 480C340 480 340 424 372 424H464";
const c4 = (dome, wave, small = false) => {
  const id = `m4${++uid}`;
  const t = small ? 58 : 38;
  const g = small ? 22 : 16;
  return `<mask id="${id}"><rect width="512" height="540" fill="#fff"/><path d="${WAVE}" fill="none" stroke="#000" stroke-width="${t + 2 * g}" stroke-linecap="round" stroke-linejoin="round"/></mask><path d="${DOME}" fill="${dome}" mask="url(#${id})"/><path d="${WAVE}" fill="none" stroke="${wave}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round"/>`;
};

const concepts = [
  {
    n: 1,
    title: "1  Kiyi / contour rings",
    sub: "Topographic ripples around an abstract island",
    draw: (tone) => (tone === "color" ? c1(SAND) : c1(Array.isArray(tone) ? tone[0] : tone, true)),
    notes: ["+ ripples = alerts, contour = island; animates well", "- reads as a water drop / eye / fingerprint", "- 3 rings die at 16 px; blob outline looks hand-made", "Verdict: rejected (organic shape can not be made crisp)"],
  },
  {
    n: 2,
    title: "2  Ada silueti / island + pulse cut",
    sub: "Rounded-polygon island with a heartbeat knock-out",
    draw: (tone) => c2(tone === "color" ? SAND : Array.isArray(tone) ? tone[0] : tone),
    notes: ["+ strong single-colour silhouette, pulse = tagline", "- reads as a hand, boot or frying pan (Cyprus is a pan)", "- a recognisable island map is politically loaded for a", "  KKTC news brand: DESIGN.md says no map. Rejected."],
  },
  {
    n: 3,
    title: "3  Yansima / dome over water lines",
    sub: "Half sun-island with headline-like wave bars",
    draw: (tone) => c3(tone === "color" ? SAND : Array.isArray(tone) ? tone[0] : tone),
    notes: ["+ bold, works at 16 px, news lines = water", "- instantly a sunset / weather glyph, many apps own it", "- nothing says pulse or notification", "Verdict: rejected (clean but generic)"],
  },
  {
    n: 4,
    title: "4  Nabiz Dalgasi / island + swell  (CHOSEN)",
    sub: "A dome pierced by one sea swell that is also a pulse",
    draw: (tone) => (tone === "color" ? c4(SAND, AMB) : Array.isArray(tone) ? c4(tone[0], tone[1]) : c4(tone, tone)),
    notes: ["+ one idea: island + sea + pulse (the tagline, drawn)", "+ constant-gap interlock = crafted; 1 + 1 shapes only", "+ mono works (the gap does the separation), small cut at 16 px", "- risk: could read as an activity glyph; the dome, the soft asymmetric swell and the amber answer it.", "Verdict: CHOSEN"],
  },
];

const W = 1280;
const H = 720;
function sheet(c) {
  const tile = (x, y, size, bg, tone, rx = 0.22) =>
    `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 512 512"><clipPath id="k${++uid}"><rect width="512" height="512" rx="${512 * rx}"/></clipPath><g clip-path="url(#k${uid})"><rect width="512" height="512" fill="${bg}"/><g transform="translate(256 256) scale(.78) translate(-256 -${c.n === 4 ? 325 : 256})">${c.draw(tone)}</g></g></svg>`;
  const plain = (x, y, size, bg, tone) =>
    `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 512 512"><rect width="512" height="512" fill="${bg}" rx="28"/><g transform="translate(256 256) scale(.74) translate(-256 -${c.n === 4 ? 325 : 256})">${c.draw(tone)}</g></svg>`;
  let o = `<rect width="${W}" height="${H}" fill="${colors.light.bg}"/>`;
  o += text(c.title, 48, 70, 34, INK, f700);
  o += text(c.sub, 48, 108, 20, palette.sand[600]);
  o += tile(48, 140, 400, SEA, "color");
  o += plain(480, 140, 190, SAND, c.n === 4 ? [palette.sea[700], AMB_L] : SEA);
  o += plain(690, 140, 190, SEA_D, "color");
  o += plain(480, 350, 190, "#FFFFFF", INK);
  o += plain(690, 350, 190, "#000000", "#FFFFFF");
  // size ladder on sea
  let x = 480;
  for (const px of [96, 60, 40, 29, 16]) {
    o += tile(x, 580, px, SEA, "color", 0.22);
    x += px + 24;
  }
  o += text("96 / 60 / 40 / 29 / 16 px", 480, 560, 15, palette.sand[600]);
  // notes
  let ny = 190;
  for (const l0 of c.notes) {
    const strong = l0.startsWith("Verdict") || l0.includes("CHOSEN");
    for (const l of wrap(l0.replace(/^ +/, ""), 40)) {
      o += text(l, 920, ny, 16, strong ? INK : palette.sand[700], strong ? f700 : f600);
      ny += 24;
    }
    ny += 10;
  }
  o += text("Colours: brand sea 600, limestone, amber (sun / pulse)", 48, H - 28, 15, palette.sand[600]);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${o}</svg>\n`;
}
const png = (s, w) => new Resvg(s, { fitTo: { mode: "width", value: w } }).render().asPng();
for (const c of concepts) {
  const s = sheet(c);
  fs.writeFileSync(path.join(HERE, `concept-${c.n}.svg`), s);
  fs.writeFileSync(path.join(HERE, `concept-${c.n}.png`), png(s, W));
}

// ---- "before": the previous mark (dome + wavy line + sun dot + pulse ring on a sea gradient), rebuilt for the critique sheet
{
  const OLD = { dome: "M84 340C84 238 152 184 232 184S380 238 380 340Z", wave: "M88 398C128 374 176 416 224 392C272 368 320 416 368 392C390 380 410 384 430 394", c: [396, 150] };
  const oldSym = (tone, detail = true) => {
    const [d, w, sn] = tone === "mono" ? [INK, INK, INK] : [SAND, palette.sea[100], AMB];
    return `<g transform="translate(256 262) translate(-258 -259)"><path d="${OLD.dome}" fill="${d}"/><path d="${OLD.wave}" fill="none" stroke="${w}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${OLD.c[0]}" cy="${OLD.c[1]}" r="30" fill="${sn}"/>${detail && tone !== "mono" ? `<circle cx="${OLD.c[0]}" cy="${OLD.c[1]}" r="52" fill="none" stroke="${SAND}" stroke-opacity=".38" stroke-width="9"/>` : ""}</g>`;
  };
  const tileOld = (x, y, size, detail = true) =>
    `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 512 512"><defs><linearGradient id="og${++uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette.sea[500]}"/><stop offset="1" stop-color="${palette.sea[800]}"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="url(#og${uid})"/><g transform="translate(256 256) scale(.98) translate(-256 -256)">${oldSym("color", detail)}</g></svg>`;
  let o = `<rect width="${W}" height="${H}" fill="${colors.light.bg}"/>`;
  o += text("0  Before: the previous mark (critique)", 48, 70, 34, INK, f700);
  o += text("Dome + wavy line + sun dot + pulse ring on a sea gradient", 48, 108, 20, palette.sand[600]);
  o += tileOld(48, 140, 400);
  let x = 480;
  for (const px of [128, 60, 29, 32, 16]) {
    o += tileOld(x, 140 + (128 - px), px, px > 40);
    x += px + 28;
  }
  o += text("128 / 60 / 29 / favicon 32 / 16 px", 480, 300, 15, palette.sand[600]);
  o += `<rect x="480" y="330" width="190" height="190" rx="28" fill="${SAND}"/><svg x="480" y="330" width="190" height="190" viewBox="0 0 512 512"><g transform="translate(256 256) scale(.74) translate(-256 -256)">${oldSym("mono")}</g></svg>`;
  o += `<rect x="690" y="330" width="190" height="190" rx="28" fill="${SEA_D}"/><svg x="690" y="330" width="190" height="190" viewBox="0 0 512 512"><g transform="translate(256 256) scale(.74) translate(-256 -256)">${oldSym("color")}</g></svg>`;
  const notes = [
    "- Three unrelated parts (dome, line, dot) that never touch: it falls apart at small sizes and has no single idea.",
    "- Reads as a generic sunrise / weather glyph; the wave is a freehand squiggle, the ring is a 9 unit hairline.",
    "- The glyph sits off-centre in its tile and the ring + gradient + ripples are lost below 60 px.",
    "- Mono version loses the sun ring; the 16 px favicon is a blue square with a white blob.",
    "- Nothing says pulse, news or notification.",
  ];
  let ny = 190;
  for (const l0 of notes) for (const l of wrap(l0, 40)) { o += text(l, 920, ny, 16, palette.sand[700]); ny += 24; }
  const sv = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${o}</svg>`;
  fs.writeFileSync(path.join(HERE, "before.svg"), `${sv}\n`);
  fs.writeFileSync(path.join(HERE, "before.png"), png(sv, W));
}
// overview 2x2 (thumbnails of the PNG sheets)
{
  const imgs = concepts.map((c) => fs.readFileSync(path.join(HERE, `concept-${c.n}.png`)).toString("base64"));
  const w = 640;
  const h = 360;
  const body = imgs.map((b, i) => `<image x="${(i % 2) * w}" y="${Math.floor(i / 2) * h}" width="${w}" height="${h}" href="data:image/png;base64,${b}"/>`).join("");
  fs.writeFileSync(path.join(HERE, "overview.png"), png(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}">${body}</svg>`, w * 2));
}
console.log("concepts: 4 sheets + overview written");
