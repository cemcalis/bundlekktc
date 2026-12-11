// @ts-nocheck -- satori element trees are loosely typed; the public surface is typed in render.ts / types.ts.
// ada-allow-color-file: server-rendered social card artwork (satori) / sample scenes; palette comes from @ada/tokens with fixed overlay literals.
// Card templates: pure functions (data, theme) -> satori element tree. Geometry constants here ARE the spec
// (docs/design/social-cards.md). Colors/icons come from @ada/tokens; the brand from @ada/shared (never a literal name).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brand, CATEGORIES } from "@ada/shared";
import { categoryColors, colors, palette } from "@ada/tokens";
import { catIcon, fallback, iconUri, qr, svgUri } from "./art";
import { brandLockup, lockupTone } from "./brand-mark";
import { clamp, fit, wrap } from "./fit";
import { FAM } from "./fonts";

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.tr]));
const T = { palette };

export const FORMATS = {
  story: { w: 1080, h: 1920, safeTop: 250, safeBottom: 340 },
  portrait: { w: 1080, h: 1350 },
  square: { w: 1080, h: 1080 },
  og: { w: 1200, h: 630 },
};
export const theme = (name) => ({ name, ...colors[name], cat: categoryColors[name] });
const MARK_CANDIDATES = [
  fileURLToPath(new URL("../../../data/social/mark-tile.svg", import.meta.url)),
  resolve(process.cwd(), "data/social/mark-tile.svg"),
  resolve(process.cwd(), "apps/api/data/social/mark-tile.svg"),
];
const MARK = svgUri(readFileSync(MARK_CANDIDATES.find((p) => existsSync(p)) ?? MARK_CANDIDATES[0], "utf8"));
const LIGHT = T.palette.neutral[0]; // light ink on dark cards (pure white)
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const DOWN = T.palette.terracotta[500]; // price down is NOT red: red is reserved for breaking news

// ------------------------------------------------------------------ primitives
const h = (style, children) => ({
  type: "div",
  props: {
    style: { display: "flex", ...style },
    children: Array.isArray(children) ? children.filter(Boolean) : children,
  },
});
const t = (style, text) => h({ whiteSpace: "nowrap", ...style }, String(text));
let FOCUS = "50% 40%";
const img = (src, w, hh, style = {}) => ({
  type: "img",
  props: { src, width: w, height: hh, style: { objectFit: "cover", objectPosition: FOCUS, ...style } },
});
const abs = (style, children) => h({ position: "absolute", ...style }, children);
const lines = (ls, size, color, lh = 1.08, family = FAM.display, weight = 700, tracking = -0.012) =>
  h(
    { flexDirection: "column" },
    ls.map((l) =>
      t(
        {
          fontFamily: family,
          fontWeight: weight,
          fontSize: size,
          lineHeight: lh,
          color,
          letterSpacing: tracking * size,
        },
        l,
      ),
    ),
  );

const brandBar = (th, size = 56, color) => {
  // Generated lockup (symbol + outlined wordmark, scripts/build-brand-assets.mjs); falls back to tile + live text when absent.
  const lock = brandLockup(lockupTone(th.name, color));
  if (lock) {
    const hh = Math.round(size * 1.05);
    return h({ alignItems: "center" }, [img(lock.uri, Math.round(hh * lock.aspect), hh)]);
  }
  return brandBarLegacy(th, size, color);
};
const brandBarLegacy = (th, size = 56, color) =>
  h({ alignItems: "center" }, [
    img(MARK, size, size, { borderRadius: size * 0.22 }),
    t(
      {
        marginLeft: size * 0.3,
        fontFamily: FAM.display,
        fontWeight: 700,
        fontSize: size * 0.7,
        color: color ?? th.text1,
        letterSpacing: -0.01 * size * 0.7,
      },
      brand.name,
    ),
  ]);

const catPill = (th, cat, size = 24) => {
  const c = th.cat[cat];
  return h(
    {
      alignItems: "center",
      background: c.fill,
      borderRadius: 999,
      padding: `${size * 0.4}px ${size * 0.85}px ${size * 0.4}px ${size * 0.6}px`,
    },
    [
      img(iconUri(catIcon(cat), c.on, size, 2.2), size, size),
      t(
        {
          marginLeft: size * 0.4,
          fontFamily: FAM.sans,
          fontWeight: 700,
          fontSize: size,
          color: c.on,
          letterSpacing: 0.08 * size,
        },
        CATEGORY_LABEL[cat].toLocaleUpperCase("tr-TR"),
      ),
    ],
  );
};

const sourceLine = (th, d, size = 26, color) =>
  h({ alignItems: "center" }, [
    t(
      {
        marginRight: size * 0.28,
        fontFamily: FAM.sans,
        fontWeight: 400,
        fontSize: size,
        color: color ?? th.text2,
      },
      "Kaynak:",
    ),
    t({ fontFamily: FAM.sans, fontWeight: 700, fontSize: size, color: color ?? th.text1 }, d.source),
    t(
      {
        margin: `0 ${size * 0.4}px`,
        fontFamily: FAM.sans,
        fontWeight: 700,
        fontSize: size,
        color: color ?? th.text3,
      },
      "·",
    ),
    t({ fontFamily: FAM.sans, fontWeight: 400, fontSize: size, color: color ?? th.text2 }, d.time),
    d.sourceCount > 1 &&
      t(
        {
          margin: `0 ${size * 0.4}px`,
          fontFamily: FAM.sans,
          fontWeight: 700,
          fontSize: size,
          color: color ?? th.text3,
        },
        "·",
      ),
    d.sourceCount > 1 &&
      t(
        { fontFamily: FAM.sans, fontWeight: 400, fontSize: size, color: color ?? th.text2 },
        `${d.sourceCount} kaynak`,
      ),
  ]);
const linkChip = (th, d, size = 26, color) =>
  h({ alignItems: "center" }, [
    img(iconUri("Link", color ?? th.brand, size, 2.4), size, size),
    t(
      { marginLeft: 10, fontFamily: FAM.sans, fontWeight: 700, fontSize: size, color: color ?? th.brand },
      d.link,
    ),
  ]);
const aiChip = (th, size = 22, color) =>
  h({ alignItems: "center" }, [
    img(iconUri("Sparkles", color ?? th.accentText, size, 2.2), size, size),
    t(
      { marginLeft: 8, fontFamily: FAM.sans, fontWeight: 700, fontSize: size, color: color ?? th.accentText },
      "AI özeti",
    ),
  ]);
const credit = (d, size = 20) =>
  t(
    {
      fontFamily: FAM.sans,
      fontWeight: 600,
      fontSize: size,
      color: LIGHT,
      background: "rgba(7,23,30,0.62)",
      padding: `${size * 0.3}px ${size * 0.7}px`,
      borderRadius: 999,
    },
    `Görsel: ${d.source}`,
  );

const summaryLines = (text, size, maxW, maxLines) =>
  !text ? [] : clamp(wrap(text, "Manrope", 400, size, maxW), maxLines, "Manrope", 400, size, maxW).lines;
const artFor = (d, w, hh, th) => {
  if (d.photo) {
    FOCUS = `${Math.round((d.fx ?? 0.5) * 100)}% ${Math.round((d.fy ?? 0.4) * 100)}%`;
    return d.photo;
  }
  FOCUS = "50% 50%";
  return fallback(d.cat, w, hh, th.name);
};
const root = (f, th, children, extra = {}) =>
  h(
    { position: "relative", width: f.w, height: f.h, background: th.bg, overflow: "hidden", ...extra },
    children,
  );

// ------------------------------------------------------------------ STANDARD
export function story(d, th) {
  const f = FORMATS.story;
  const pad = 64;
  const bottom = 1580; // everything key sits in y 250..1580
  const fh = fit(d.headline, {
    maxSize: 88,
    minSize: 56,
    maxW: f.w - 2 * pad,
    maxLines: 5,
    maxH: 520,
    lineHeight: 1.06,
  });
  const sl = summaryLines(d.summary, 34, f.w - 2 * pad, 3);
  const dark = th.name === "dark";
  const contentH = 52 + 28 + fh.height + 30 + sl.length * 48 + 40 + 34 + 22 + 34;
  const top = bottom - contentH;
  const txt1 = th.text1;
  const txt2 = th.text2;
  const ah = d.photo ? Math.min(f.h, Math.max(1240, top + 240)) : f.h;
  return root(f, th, [
    img(artFor(d, f.w, ah, th), f.w, ah, { position: "absolute", left: 0, top: 0 }),
    abs({
      left: 0,
      top: 0,
      width: f.w,
      height: 480,
      backgroundImage: "linear-gradient(180deg, rgba(7,23,30,0.66) 0%, rgba(7,23,30,0) 100%)",
    }),
    dark
      ? abs({
          left: 0,
          top: top - 420,
          width: f.w,
          height: f.h - top + 420,
          backgroundImage: `linear-gradient(180deg, ${rgba(th.bg, 0)} 0%, ${rgba(th.bg, 0.78)} 38%, ${rgba(th.bg, 0.94)} 62%, ${th.bg} 100%)`,
        })
      : abs({
          left: 0,
          top: top - 70,
          width: f.w,
          height: f.h - top + 70,
          background: th.surface,
          borderRadius: "64px 64px 0 0",
        }),
    abs({ left: pad, top: 272 }, brandBar(th, 60, LIGHT)),
    abs({ left: pad, right: pad, top, flexDirection: "column" }, [
      h({}, catPill(th, d.cat, 26)),
      h({ height: 28 }, ""),
      lines(fh.lines, fh.size, txt1, 1.06),
      h({ height: 30 }, ""),
      lines(sl, 34, txt2, 1.41, FAM.sans, 400, 0),
      h({ height: 40 }, ""),
      sourceLine(th, d, 28, undefined),
      h({ height: 22 }, ""),
      h({ justifyContent: "space-between", alignItems: "center" }, [
        linkChip(th, d, 28),
        d.ai !== false && aiChip(th, 24),
      ]),
    ]),
    d.photo && abs({ right: pad, top: 272 }, credit(d, 22)),
  ]);
}

export function portrait(d, th, opts = {}) {
  const f = FORMATS.portrait;
  const pad = 56;
  const iw = f.w - 2 * pad;
  const ih = 600;
  const fh = fit(d.headline, {
    maxSize: 66,
    minSize: 46,
    maxW: iw,
    maxLines: 4,
    maxH: 280,
    lineHeight: 1.07,
  });
  const sl = summaryLines(d.summary, 30, iw, 2);
  const bodyTop = 148 + ih + 40;
  return root(f, th, [
    abs({ left: pad, top: 56, width: iw, justifyContent: "space-between", alignItems: "center" }, [
      brandBar(th, 56),
      t(
        { fontFamily: FAM.sans, fontWeight: 600, fontSize: 24, color: th.text3 },
        opts.index ? `${opts.index} / ${opts.total}` : d.time,
      ),
    ]),
    opts.progress && progress(th, opts.progress[0], opts.progress[1], pad, iw),
    h(
      {
        position: "absolute",
        left: pad,
        top: 148,
        width: iw,
        height: ih,
        borderRadius: 36,
        overflow: "hidden",
        border: `2px solid ${th.border}`,
      },
      [
        img(artFor(d, iw, ih, th), iw, ih),
        abs({ left: 28, top: 28 }, catPill(th, d.cat, 24)),
        d.photo && abs({ left: 28, bottom: 28 }, credit(d, 20)),
      ],
    ),
    abs({ left: pad, top: bodyTop, width: iw, flexDirection: "column" }, [
      lines(fh.lines, fh.size, th.text1, 1.07),
      h({ height: 18 }, ""),
      lines(sl, 30, th.text2, 1.4, FAM.sans, 400, 0),
    ]),
    abs(
      {
        left: pad,
        right: pad,
        bottom: 56,
        height: 92,
        borderTop: `2px solid ${th.border}`,
        paddingTop: 20,
        flexDirection: "column",
        justifyContent: "space-between",
      },
      [
        h({ justifyContent: "space-between", alignItems: "center" }, [
          sourceLine(th, d, 26),
          d.ai !== false && aiChip(th, 22),
        ]),
        linkChip(th, d, 26),
      ],
    ),
  ]);
}

export function square(d, th) {
  const f = FORMATS.square;
  const pad = 48;
  const iw = f.w - 2 * pad;
  const ih = 336;
  const fh = fit(d.headline, {
    maxSize: 60,
    minSize: 42,
    maxW: iw,
    maxLines: 3,
    maxH: 210,
    lineHeight: 1.07,
  });
  const sl = summaryLines(d.summary, 28, iw, 2);
  return root(f, th, [
    abs({ left: pad, top: 44, width: iw, justifyContent: "space-between", alignItems: "center" }, [
      brandBar(th, 50),
      sourceLine(th, d, 24),
    ]),
    h(
      {
        position: "absolute",
        left: pad,
        top: 120,
        width: iw,
        height: ih,
        borderRadius: 32,
        overflow: "hidden",
        border: `2px solid ${th.border}`,
      },
      [
        img(artFor(d, iw, ih, th), iw, ih),
        abs({ left: 24, top: 24 }, catPill(th, d.cat, 22)),
        d.photo && abs({ right: 24, bottom: 24 }, credit(d, 18)),
      ],
    ),
    abs({ left: pad, top: 120 + ih + 30, width: iw, flexDirection: "column" }, [
      lines(fh.lines, fh.size, th.text1, 1.07),
      h({ height: 14 }, ""),
      lines(sl, 28, th.text2, 1.38, FAM.sans, 400, 0),
    ]),
    abs({ left: pad, right: pad, bottom: 44, justifyContent: "space-between", alignItems: "center" }, [
      linkChip(th, d, 26),
      d.ai !== false && aiChip(th, 22),
    ]),
  ]);
}

export function og(d, th) {
  const f = FORMATS.og;
  const pad = 56;
  const iw = 436;
  const ih = f.h - 2 * 48;
  const colW = f.w - pad - iw - 48 - 44;
  const fh = fit(d.headline, {
    maxSize: 56,
    minSize: 38,
    maxW: colW,
    maxLines: 5,
    maxH: 300,
    lineHeight: 1.08,
  });
  return root(f, th, [
    abs({ left: pad, top: 52 }, brandBar(th, 48)),
    abs({ left: pad, top: 138 }, catPill(th, d.cat, 20)),
    abs(
      { left: pad, top: 196, width: colW, flexDirection: "column" },
      lines(fh.lines, fh.size, th.text1, 1.08),
    ),
    abs({ left: pad, bottom: 48, flexDirection: "column" }, [
      sourceLine(th, d, 22),
      h({ height: 10 }, ""),
      linkChip(th, d, 22),
    ]),
    h(
      {
        position: "absolute",
        right: 48,
        top: 48,
        width: iw,
        height: ih,
        borderRadius: 36,
        overflow: "hidden",
        border: `2px solid ${th.border}`,
      },
      [img(artFor(d, iw, ih, th), iw, ih), d.photo && abs({ left: 18, bottom: 18 }, credit(d, 17))],
    ),
  ]);
}

// ------------------------------------------------------------------ BREAKING ("SON DAKİKA"): typography first, red reserved for this template
export function breaking(d, th, format) {
  const f = FORMATS[format];
  const pad = format === "og" ? 56 : 64;
  const iw = f.w - 2 * pad;
  const bandH = format === "story" ? 124 : format === "og" ? 84 : 104;
  const bandTop = format === "story" ? 268 : 0;
  const fs1 = format === "story" ? 40 : format === "og" ? 28 : 36;
  const sizes = {
    story: [112, 68, 6, 700],
    portrait: [86, 56, 5, 520],
    square: [76, 50, 5, 420],
    og: [60, 40, 4, 280],
  }[format];
  const fh = fit(d.headline, {
    maxSize: sizes[0],
    minSize: sizes[1],
    maxW: iw,
    maxLines: sizes[2],
    maxH: sizes[3],
    lineHeight: 1.06,
  });
  const blockH = 48 + 32 + fh.height;
  const bTop =
    format === "story"
      ? 1450 - blockH
      : format === "og"
        ? bandTop + bandH + 40
        : Math.max(bandTop + bandH + 48, f.h - 52 - 110 - 56 - blockH);
  const dotX = pad + 20;
  const dotY = bandTop + bandH / 2;
  const rings = [140, 260, 400, 560, 760].map((r, i) =>
    abs(
      {
        left: dotX - r,
        top: dotY - r,
        width: r * 2,
        height: r * 2,
        borderRadius: 999,
        border: `2px solid ${rgba(th.breaking, 0.2 - i * 0.03)}`,
      },
      "",
    ),
  );
  return root(
    f,
    th,
    [
      ...rings,
      abs(
        {
          left: 0,
          right: 0,
          top: bandTop,
          height: bandH,
          background: th.breaking,
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: pad,
          paddingRight: pad,
        },
        [
          h({ alignItems: "center" }, [
            h(
              {
                width: fs1 * 0.5,
                height: fs1 * 0.5,
                borderRadius: 999,
                background: th.onBreaking,
                boxShadow: `0 0 0 ${fs1 * 0.22}px ${rgba(th.onBreaking, 0.28)}`,
              },
              "",
            ),
            t(
              {
                marginLeft: fs1 * 0.6,
                fontFamily: FAM.sans,
                fontWeight: 700,
                fontSize: fs1,
                color: th.onBreaking,
                letterSpacing: 0.14 * fs1,
              },
              "SON DAKİKA",
            ),
          ]),
          t({ fontFamily: FAM.sans, fontWeight: 700, fontSize: fs1, color: th.onBreaking }, d.time),
        ],
      ),
      abs({ left: pad, top: bTop, width: iw, flexDirection: "column" }, [
        h({}, catPill(th, d.cat, format === "og" ? 18 : 24)),
        h({ height: format === "og" ? 20 : 32 }, ""),
        lines(fh.lines, fh.size, th.text1, 1.06),
      ]),
      abs(
        {
          left: pad,
          right: pad,
          bottom: format === "story" ? 1920 - 1580 : 52,
          justifyContent: "space-between",
          alignItems: "flex-end",
        },
        [
          h({ flexDirection: "column" }, [
            sourceLine(th, d, format === "og" ? 22 : 28),
            h({ height: 16 }, ""),
            linkChip(th, d, format === "og" ? 22 : 28),
          ]),
          brandBar(th, format === "og" ? 44 : 56),
        ],
      ),
    ].filter(Boolean),
  );
}

const progress = (th, active, count, pad, iw) =>
  abs(
    { left: pad, top: 24, width: iw },
    Array.from({ length: count }, (_, i) =>
      h(
        {
          flex: 1,
          height: 6,
          borderRadius: 3,
          marginRight: i < count - 1 ? 8 : 0,
          background: i <= active ? th.brand : th.border,
        },
        "",
      ),
    ),
  );

// ------------------------------------------------------------------ DAILY DIGEST CAROUSEL (portrait 1080x1350): cover, 5 slides, CTA
export function digestCover(dg, th) {
  const f = FORMATS.portrait;
  const pad = 64;
  const iw = f.w - 2 * pad;
  const dark = th.name === "dark";
  const bg = dark
    ? `linear-gradient(160deg, ${T.palette.sea[800]} 0%, ${T.palette.sea[950]} 70%)`
    : `linear-gradient(160deg, ${th.brandSoft} 0%, ${th.bg} 70%)`;
  const ink = dark ? LIGHT : th.text1;
  const sub = dark ? T.palette.sea[200] : th.text2;
  const rows = dg.items.map((it, i) => {
    const ls = clamp(wrap(it.headline, "Fraunces", 600, 34, iw - 96), 2, "Fraunces", 600, 34, iw - 96).lines;
    const c = th.cat[it.cat];
    return h(
      {
        alignItems: "center",
        paddingTop: 22,
        paddingBottom: 22,
        borderTop: `2px solid ${dark ? rgba(LIGHT, 0.14) : th.border}`,
      },
      [
        h(
          {
            width: 56,
            height: 56,
            borderRadius: 999,
            background: c.fill,
            alignItems: "center",
            justifyContent: "center",
            marginRight: 26,
            flexShrink: 0,
          },
          t({ fontFamily: FAM.sans, fontWeight: 700, fontSize: 26, color: c.on }, i + 1),
        ),
        lines(ls, 34, ink, 1.18, FAM.display, 600, -0.003),
      ],
    );
  });
  return root(f, th, [
    abs({ left: 0, top: 0, width: f.w, height: f.h, backgroundImage: bg }, ""),
    ...[260, 420, 600, 800].map((r, i) =>
      abs(
        {
          left: 920 - r,
          top: 120 - r,
          width: r * 2,
          height: r * 2,
          borderRadius: 999,
          border: `2px solid ${rgba(dark ? LIGHT : T.palette.sea[600], 0.14 - i * 0.025)}`,
        },
        "",
      ),
    ),
    abs({ left: pad, top: 60, width: iw, justifyContent: "space-between", alignItems: "center" }, [
      brandBar(th, 56, ink),
      h(
        {
          alignItems: "center",
          background: dark ? rgba(LIGHT, 0.1) : th.brandSoft,
          borderRadius: 999,
          padding: "10px 22px",
        },
        t(
          {
            fontFamily: FAM.sans,
            fontWeight: 700,
            fontSize: 22,
            color: dark ? LIGHT : th.brandSoftText,
            letterSpacing: 1.6,
          },
          dg.edition.toLocaleUpperCase("tr-TR"),
        ),
      ),
    ]),
    abs({ left: pad, top: 168, width: iw, flexDirection: "column" }, [
      t(
        {
          fontFamily: FAM.display,
          fontWeight: 700,
          fontSize: 116,
          lineHeight: 1,
          color: ink,
          letterSpacing: -2.3,
        },
        dg.title,
      ),
      h({ height: 14 }, ""),
      t({ fontFamily: FAM.sans, fontWeight: 600, fontSize: 30, color: sub }, dg.date),
    ]),
    abs({ left: pad, top: 440, width: iw, flexDirection: "column" }, rows),
    abs({ left: pad, right: pad, bottom: 52, justifyContent: "space-between", alignItems: "center" }, [
      t(
        { fontFamily: FAM.sans, fontWeight: 600, fontSize: 24, color: sub },
        `${dg.items.length} haber · ${dg.items.length + 2} kart`,
      ),
      h(
        {
          alignItems: "center",
          background: dark ? th.brand : th.brand,
          borderRadius: 999,
          padding: "14px 26px",
        },
        [
          t(
            { marginRight: 10, fontFamily: FAM.sans, fontWeight: 700, fontSize: 26, color: th.brandContrast },
            "Kaydır",
          ),
          img(iconUri("ChevronRight", th.brandContrast, 28, 2.6), 28, 28),
        ],
      ),
    ]),
  ]);
}
export const digestSlide = (item, th, i, total) =>
  portrait(item, th, { index: i + 1, total, progress: [i + 1, total + 2] });
export function digestCta(dg, th) {
  const f = FORMATS.portrait;
  const pad = 64;
  const iw = f.w - 2 * pad;
  const dark = th.name === "dark";
  const ink = dark ? LIGHT : th.text1;
  const q = 340;
  const ch = (icon, label) =>
    h({ alignItems: "center", marginRight: 14 }, [
      h(
        {
          alignItems: "center",
          background: th.surface,
          border: `2px solid ${th.border}`,
          borderRadius: 999,
          padding: "12px 22px 12px 16px",
        },
        [
          img(iconUri(icon, th.brand, 28, 2.2), 28, 28),
          t({ marginLeft: 10, fontFamily: FAM.sans, fontWeight: 700, fontSize: 24, color: th.text1 }, label),
        ],
      ),
    ]);
  return root(f, th, [
    progress(th, dg.items.length + 1, dg.items.length + 2, pad, iw),
    abs({ left: pad, top: 56 }, brandBar(th, 56)),
    abs({ left: pad, top: 190, width: iw, flexDirection: "column" }, [
      lines(["Tüm haberler,", "tek yerde."], 92, ink, 1.02),
      h({ height: 26 }, ""),
      lines(
        wrap(
          "Günün özeti, nöbetçi eczaneler, hava ve döviz: her sabah, her gelişmede.",
          "Manrope",
          400,
          32,
          500,
        ),
        32,
        th.text2,
        1.4,
        FAM.sans,
        400,
        0,
      ),
    ]),
    abs(
      {
        right: pad,
        top: 330,
        width: q + 36,
        height: q + 36,
        background: "#FFFFFF",
        borderRadius: 40,
        border: `2px solid ${th.border}`,
        alignItems: "center",
        justifyContent: "center",
      },
      img(
        qr(
          `https://${brand.domain}/?utm_source=instagram&utm_medium=social&utm_campaign=digest`,
          q,
          T.palette.sea[900],
          "#FFFFFF",
        ),
        q,
        q,
      ),
    ),
    abs({ left: pad, top: 780, flexDirection: "column" }, [
      t(
        { fontFamily: FAM.sans, fontWeight: 700, fontSize: 22, color: th.text3, letterSpacing: 2 },
        "TAKİP ET",
      ),
      h({ height: 16 }, ""),
      h({}, [ch("MessageCircle", "WhatsApp Kanalı"), ch("Camera", "Instagram")]),
      h({ height: 14 }, ""),
      h({}, [ch("Users", "Facebook"), ch("Globe", brand.domain)]),
    ]),
    abs(
      {
        left: pad,
        right: pad,
        bottom: 56,
        borderTop: `2px solid ${th.border}`,
        paddingTop: 24,
        justifyContent: "space-between",
        alignItems: "center",
      },
      [
        t({ fontFamily: FAM.display, fontWeight: 600, fontSize: 34, color: th.text1 }, brand.tagline_tr),
        t(
          { fontFamily: FAM.sans, fontWeight: 600, fontSize: 22, color: th.text3 },
          "Haberler yayıncılarına aittir: kaynağa gitmek için bağlantıya dokunun.",
        ),
      ].slice(0, 1),
    ),
  ]);
}

// ------------------------------------------------------------------ CATEGORY-COLORED (no-image template: gradient + pattern + icon in category colors)
export function categoryColored(d, th) {
  const f = FORMATS.portrait;
  const pad = 64;
  const iw = f.w - 2 * pad;
  const c = th.cat[d.cat];
  const fh = fit(d.headline, {
    maxSize: 80,
    minSize: 54,
    maxW: iw,
    maxLines: 5,
    maxH: 440,
    lineHeight: 1.05,
  });
  const sc = th.name === "dark" ? LIGHT : c.on; // dark gradients are dark: text must be light there
  return root(f, th, [
    img(fallback(d.cat, f.w, f.h, th.name, { corner: true }), f.w, f.h, {
      position: "absolute",
      left: 0,
      top: 0,
    }),
    abs({
      left: 0,
      top: 640,
      width: f.w,
      height: 710,
      backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.30) 100%)",
    }),
    abs({ left: pad, top: 60 }, brandBar(th, 56, sc)),
    abs({ left: pad, top: 520, flexDirection: "column", width: iw }, [
      h(
        { alignItems: "center", background: rgba("#000000", 0.2), borderRadius: 999, padding: "12px 26px" },
        t(
          { fontFamily: FAM.sans, fontWeight: 700, fontSize: 26, color: sc, letterSpacing: 2.4 },
          CATEGORY_LABEL[d.cat].toLocaleUpperCase("tr-TR"),
        ),
      ),
      h({ height: 30 }, ""),
      lines(fh.lines, fh.size, sc, 1.05),
    ]),
    abs({ left: pad, right: pad, bottom: 56, justifyContent: "space-between", alignItems: "center" }, [
      h({ flexDirection: "column" }, [
        sourceLine(th, d, 28, sc),
        h({ height: 14 }, ""),
        linkChip(th, d, 28, sc),
      ]),
      d.ai !== false && aiChip(th, 24, sc),
    ]),
  ]);
}

// ------------------------------------------------------------------ SERVICES CARD: weather + FX/gold + duty pharmacies (story or portrait)
export function servicesCard(sv, th, format) {
  const f = FORMATS[format];
  const st = format === "story";
  const pad = st ? 64 : 56;
  const big = st ? 92 : 78;
  const row = st ? 64 : 60;
  const fz = st ? 30 : 30;
  const card = (title, icon, children) =>
    h(
      {
        flexDirection: "column",
        background: th.surface,
        border: `2px solid ${th.border}`,
        borderRadius: 32,
        padding: st ? "28px 32px" : "26px 32px",
      },
      [
        h({ alignItems: "center", marginBottom: st ? 14 : 10 }, [
          img(iconUri(icon, th.brand, st ? 32 : 28, 2.2), st ? 32 : 28, st ? 32 : 28),
          t(
            {
              marginLeft: 12,
              fontFamily: FAM.sans,
              fontWeight: 700,
              fontSize: st ? 24 : 21,
              color: th.text2,
              letterSpacing: 0.08 * 22,
            },
            title.toLocaleUpperCase("tr-TR"),
          ),
        ]),
        ...children,
      ],
    );
  const weather = h(
    { justifyContent: "space-between" },
    sv.weather.map((w) =>
      h({ flexDirection: "column", alignItems: "center", flex: 1 }, [
        t({ fontFamily: FAM.sans, fontWeight: 600, fontSize: st ? 25 : 25, color: th.text2 }, w.city),
        h({ height: 8 }, ""),
        img(
          iconUri(w.icon, th.name === "dark" ? th.accent : T.palette.amber[600], st ? 56 : 46, 2),
          st ? 56 : 46,
          st ? 56 : 46,
        ),
        t({ fontFamily: FAM.display, fontWeight: 700, fontSize: st ? 56 : 44, color: th.text1 }, `${w.t}°`),
      ]),
    ),
  );
  const fx = sv.fx.map((r, i) => {
    const up = r.d >= 0;
    const col = up ? th.success : th.name === "dark" ? T.palette.terracotta[400] : DOWN;
    return h(
      {
        height: row,
        alignItems: "center",
        justifyContent: "space-between",
        borderTop: i ? `2px solid ${th.border}` : "none",
      },
      [
        t({ fontFamily: FAM.sans, fontWeight: 600, fontSize: fz, color: th.text1 }, r.k),
        h({ alignItems: "center" }, [
          t({ fontFamily: FAM.sans, fontWeight: 700, fontSize: fz + 4, color: th.text1 }, `₺${r.v}`),
          h({ width: 150, justifyContent: "flex-end", alignItems: "center" }, [
            img(iconUri(up ? "ArrowUpRight" : "ArrowDownRight", col, fz, 2.6), fz, fz),
            t(
              { marginLeft: 4, fontFamily: FAM.sans, fontWeight: 700, fontSize: fz - 4, color: col },
              `%${Math.abs(r.d).toFixed(2).replace(".", ",")}`,
            ),
          ]),
        ]),
      ],
    );
  });
  const ph = sv.pharmacies.map((p, i) =>
    h(
      {
        height: row + 6,
        alignItems: "center",
        justifyContent: "space-between",
        borderTop: i ? `2px solid ${th.border}` : "none",
      },
      [
        h({ alignItems: "center" }, [
          h(
            { background: th.brandSoft, borderRadius: 999, padding: "6px 16px", marginRight: 18 },
            t({ fontFamily: FAM.sans, fontWeight: 700, fontSize: fz - 6, color: th.brandSoftText }, p.d),
          ),
          t({ fontFamily: FAM.sans, fontWeight: 700, fontSize: fz, color: th.text1 }, p.n),
        ]),
        t({ fontFamily: FAM.sans, fontWeight: 600, fontSize: fz - 2, color: th.text2 }, p.p),
      ],
    ),
  );
  const ringCol = th.name === "dark" ? LIGHT : T.palette.sea[600];
  return root(f, th, [
    ...(st
      ? [300, 480, 680, 900].map((r, i) =>
          abs(
            {
              left: 1080 - r,
              top: 1920 - r + 40,
              width: r * 2,
              height: r * 2,
              borderRadius: 999,
              border: `2px solid ${rgba(ringCol, 0.12 - i * 0.02)}`,
            },
            "",
          ),
        )
      : []),
    h(
      {
        flexDirection: "column",
        position: "absolute",
        left: pad,
        right: pad,
        top: st ? 272 : 52,
        bottom: st ? 340 : 52,
        justifyContent: "space-between",
      },
      [
        h({ flexDirection: "column" }, [
          h({ justifyContent: "space-between", alignItems: "center" }, [
            brandBar(th, st ? 60 : 52),
            t({ fontFamily: FAM.sans, fontWeight: 600, fontSize: st ? 26 : 23, color: th.text2 }, sv.date),
          ]),
          h({ height: st ? 28 : 18 }, ""),
          t(
            {
              fontFamily: FAM.display,
              fontWeight: 700,
              fontSize: big,
              lineHeight: 1.02,
              color: th.text1,
              letterSpacing: -0.015 * big,
            },
            "Bugün KKTC’de",
          ),
          h({ height: st ? 28 : 18 }, ""),
          h({ flexDirection: "column" }, [
            sv.weather.length > 0 && card("Hava durumu", "CloudSun", [weather]),
            sv.fx.length > 0 && h({ height: sv.weather.length ? (st ? 22 : 16) : 0 }, ""),
            sv.fx.length > 0 && card("Döviz ve altın", "BadgeTurkishLira", fx),
            sv.pharmacies.length > 0 &&
              h({ height: sv.weather.length + sv.fx.length ? (st ? 22 : 16) : 0 }, ""),
            sv.pharmacies.length > 0 && card("Nöbetçi eczaneler", "Cross", ph),
          ]),
        ]),
        h({ justifyContent: "space-between", alignItems: "flex-end", paddingTop: st ? 0 : 6 }, [
          h({ flexDirection: "column" }, [
            t(
              { fontFamily: FAM.sans, fontWeight: 600, fontSize: st ? 24 : 21, color: th.text2 },
              `${sv.sourceNote} · Son kontrol ${sv.updated}`,
            ),
            h({ height: 12 }, ""),
            h({ alignItems: "center" }, [
              img(iconUri("Link", th.brand, 26, 2.4), 26, 26),
              t(
                { marginLeft: 10, fontFamily: FAM.sans, fontWeight: 700, fontSize: 26, color: th.brand },
                sv.link ?? `${brand.domain}/rehber`,
              ),
            ]),
          ]),
          !st &&
            h(
              { background: "#FFFFFF", borderRadius: 20, padding: 6, border: `2px solid ${th.border}` },
              img(
                qr(
                  `https://${brand.domain}/rehber?utm_source=instagram&utm_medium=social&utm_campaign=services`,
                  128,
                  T.palette.sea[900],
                  "#FFFFFF",
                ),
                128,
                128,
              ),
            ),
        ]),
      ],
    ),
  ]);
}

// ------------------------------------------------------------------ HUB CARD: category / rehber pages (title + subtitle on category gradient), all formats
export function hubCard(hub, th, format) {
  const f = FORMATS[format];
  const st = format === "story";
  const pad = st ? 64 : format === "og" ? 56 : 64;
  const iw = f.w - 2 * pad;
  const c = th.cat[hub.cat];
  const sc = th.name === "dark" ? LIGHT : c.on;
  const sizes = {
    story: [120, 72, 4, 560],
    portrait: [104, 64, 3, 360],
    square: [92, 56, 3, 300],
    og: [84, 52, 2, 190],
  }[format];
  const fh = fit(hub.title, {
    maxSize: sizes[0],
    minSize: sizes[1],
    maxW: iw,
    maxLines: sizes[2],
    maxH: sizes[3],
    lineHeight: 1.04,
  });
  const subSize = st ? 38 : format === "og" ? 28 : 32;
  const sub = summaryLines(hub.subtitle, subSize, iw - (format === "og" ? 120 : 0), 2);
  const textTop = st ? 900 : format === "og" ? 190 : f.h * 0.4;
  return root(f, th, [
    img(fallback(hub.cat, f.w, f.h, th.name, { corner: true }), f.w, f.h, {
      position: "absolute",
      left: 0,
      top: 0,
    }),
    abs({
      left: 0,
      top: f.h * 0.4,
      width: f.w,
      height: f.h * 0.6,
      backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.32) 100%)",
    }),
    abs(
      { left: pad, top: st ? 272 : format === "og" ? 48 : 60 },
      brandBar(th, st ? 60 : format === "og" ? 48 : 56, sc),
    ),
    abs({ left: pad, top: textTop, width: iw, flexDirection: "column" }, [
      lines(fh.lines, fh.size, sc, 1.04),
      h({ height: st ? 30 : 20 }, ""),
      lines(sub, subSize, sc, 1.34, FAM.sans, 600, 0),
    ]),
    abs(
      { left: pad, right: pad, bottom: st ? 1920 - 1580 : format === "og" ? 44 : 56, alignItems: "center" },
      [
        img(iconUri("Link", sc, st ? 30 : 26, 2.4), st ? 30 : 26, st ? 30 : 26),
        t(
          { marginLeft: 10, fontFamily: FAM.sans, fontWeight: 700, fontSize: st ? 30 : 26, color: sc },
          hub.link,
        ),
      ],
    ),
  ]);
}
