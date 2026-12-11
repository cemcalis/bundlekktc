import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { categoryColors, icons } from "@ada/tokens";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

const req = createRequire(import.meta.url);
const qrcode = req("qrcode-generator") as (
  type: number,
  ec: string,
) => {
  addData(s: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(r: number, c: number): boolean;
};

export const svgUri = (s: string) => `data:image/svg+xml;base64,${Buffer.from(s).toString("base64")}`;
export const pngUri = (b: Buffer | Uint8Array) =>
  `data:image/png;base64,${Buffer.from(b).toString("base64")}`;

// ---------------------------------------------------------------- Lucide icons
const ICON_DIR = join(dirname(req.resolve("lucide-static/package.json")), "icons");
const kebab = (s: string) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Za-z])(\d)/g, "$1-$2")
    .toLowerCase();
const innerCache = new Map<string, string>();
export function iconInner(name: string): string {
  let v = innerCache.get(name);
  if (v === undefined) {
    v = readFileSync(join(ICON_DIR, `${kebab(name)}.svg`), "utf8")
      .replace(/^[\s\S]*?<svg[^>]*>/, "")
      .replace(/<\/svg>\s*$/, "");
    innerCache.set(name, v);
  }
  return v;
}
export const iconUri = (name: string, color: string, size = 32, stroke = 2) =>
  svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${iconInner(name)}</svg>`,
  );
export const catIcon = (cat: string): string =>
  (icons.categories as Record<string, string>)[cat] ?? "Newspaper";

// ---------------------------------------------------------------- category fallback (gradient + pattern + icon)
type Pat = (w: number, h: number, c: string) => string;
const PATTERNS: Record<string, Pat> = {
  gundem: (w, h, c) =>
    [...Array(6)]
      .map(
        (_, i) =>
          `<circle cx="${w * 0.85}" cy="${h * 0.15}" r="${120 + i * 150}" fill="none" stroke="${c}" stroke-opacity="${0.22 - i * 0.03}" stroke-width="3"/>`,
      )
      .join(""),
  siyaset: (w, h, c) =>
    [...Array(14)]
      .map(
        (_, i) =>
          `<rect x="${(i * w) / 12 - 20}" y="0" width="${w / 28}" height="${h}" fill="${c}" opacity=".07"/>`,
      )
      .join(""),
  ekonomi: (w, h, c) =>
    `<polyline points="${[...Array(10)].map((_, i) => `${(i * w) / 9},${h * (0.8 - i * 0.045) - Math.sin(i * 1.7) * 40}`).join(" ")}" fill="none" stroke="${c}" stroke-opacity=".28" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`,
  spor: (_w, h, c) =>
    [...Array(7)]
      .map(
        (_, i) =>
          `<path d="M${-100 + i * 220} ${h}L${200 + i * 220} 0" stroke="${c}" stroke-opacity=".12" stroke-width="70"/>`,
      )
      .join(""),
  teknoloji: (w, h, c) =>
    [...Array(9)]
      .map(
        (_, i) =>
          `<path d="M${w * 0.1 + i * 90} ${h * 0.9}V${h * 0.2 + (i % 3) * 90}h${200 + (i % 4) * 60}" fill="none" stroke="${c}" stroke-opacity=".18" stroke-width="6" stroke-linecap="round"/><circle cx="${w * 0.1 + i * 90}" cy="${h * 0.9}" r="10" fill="${c}" opacity=".28"/>`,
      )
      .join(""),
  yasam: (w, h, c) =>
    [...Array(6)]
      .map(
        (_, i) =>
          `<path d="M0 ${h * 0.5 + i * 90}Q${w * 0.25} ${h * 0.5 + i * 90 - 60} ${w * 0.5} ${h * 0.5 + i * 90}T${w} ${h * 0.5 + i * 90}" fill="none" stroke="${c}" stroke-opacity="${0.26 - i * 0.03}" stroke-width="8"/>`,
      )
      .join(""),
  magazin: (w, h, c) =>
    [...Array(40)]
      .map(
        (_, i) =>
          `<circle cx="${(i * 197) % w}" cy="${(i * 311) % h}" r="${10 + (i % 5) * 9}" fill="${c}" opacity="${0.06 + (i % 4) * 0.04}"/>`,
      )
      .join(""),
  dunya: (w, h, c) =>
    [...Array(9)]
      .map(
        (_, i) =>
          `<ellipse cx="${w / 2}" cy="${h * 0.55}" rx="${w * 0.15 + i * 70}" ry="${h * 0.45}" fill="none" stroke="${c}" stroke-opacity=".14" stroke-width="3"/>`,
      )
      .join("") +
    `<line x1="0" y1="${h * 0.55}" x2="${w}" y2="${h * 0.55}" stroke="${c}" stroke-opacity=".16" stroke-width="3"/>`,
};

export type ThemeName = "light" | "dark";
export function fallback(
  cat: string,
  w: number,
  h: number,
  theme: ThemeName,
  { corner = false } = {},
): string {
  const tones = categoryColors[theme] as Record<string, { grad: readonly [string, string] }>;
  const col = tones[cat] ?? (tones.gundem as { grad: readonly [string, string] });
  const [a, b] = col.grad;
  const pattern = PATTERNS[cat] ?? (PATTERNS.gundem as Pat);
  const isz = Math.min(w, h) * (corner ? 0.4 : 0.46);
  const ix = corner ? w * 0.74 : w * 0.5;
  const iy = corner ? h * 0.2 : h * 0.46;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>${pattern(w, h, "#FFFFFF")}<g transform="translate(${ix - isz / 2} ${iy - isz / 2}) scale(${isz / 24})" fill="none" stroke="#FFFFFF" stroke-opacity=".88" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${iconInner(catIcon(cat))}</g></svg>`; // ada-allow-color
  return pngUri(new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng());
}

// ---------------------------------------------------------------- QR
export function qr(text: string, size: number, dark: string, light: string): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const m = 2;
  const u = size / (n + m * 2);
  let d = "";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (q.isDark(r, c))
        d += `M${((c + m) * u).toFixed(2)} ${((r + m) * u).toFixed(2)}h${u.toFixed(2)}v${u.toFixed(2)}h-${u.toFixed(2)}z`;
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${u * 1.5}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`,
  );
}

// ---------------------------------------------------------------- photo slot (policy-allowed publisher image only)
/** Crop an image buffer to exactly w x h (cover) around the focal point and return a PNG data URI. */
export async function cropPhoto(buf: Buffer, w: number, h: number, fx = 0.5, fy = 0.4): Promise<string> {
  const img = sharp(buf, { failOn: "none" }).rotate();
  const meta = await img.metadata();
  const sw = meta.width ?? w;
  const sh = meta.height ?? h;
  const s = Math.max(w / sw, h / sh);
  const rw = Math.max(w, Math.round(sw * s));
  const rh = Math.max(h, Math.round(sh * s));
  const left = Math.min(rw - w, Math.max(0, Math.round((rw - w) * fx)));
  const top = Math.min(rh - h, Math.max(0, Math.round((rh - h) * fy)));
  const out = await img.resize(rw, rh).extract({ left, top, width: w, height: h }).png().toBuffer();
  return pngUri(out);
}

/** Rasterize an SVG string (used for dev sample scenes). */
export const rasterSvg = (svg: string): Buffer =>
  Buffer.from(new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng());
