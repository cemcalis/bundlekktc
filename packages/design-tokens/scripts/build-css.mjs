// Generates src/tokens.css from src/tokens.ts (single source of truth). Run: node packages/design-tokens/scripts/build-css.mjs
import fs from "node:fs";
import { springEasing } from "../src/spring.ts";
import {
  breakpoints,
  categoryColors,
  categoryIds,
  colors,
  fontFamilies,
  glass,
  glassRgba,
  layout,
  motion,
  radii,
  shadows,
  spacing,
  type,
  zIndex,
} from "../src/tokens.ts";

const kebabRole = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const kebab = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([a-zA-Z])(\d)/g, "$1-$2")
    .toLowerCase();
const colorVars = (th) => Object.entries(colors[th]).map(([k, v]) => `  --ada-${kebab(k)}: ${v};`);
const catVars = (th) =>
  categoryIds.flatMap((id) => {
    const c = categoryColors[th][id];
    return [
      `  --ada-cat-${id}: ${c.fill};`,
      `  --ada-cat-${id}-on: ${c.on};`,
      `  --ada-cat-${id}-soft: ${c.soft};`,
      `  --ada-cat-${id}-soft-text: ${c.softText};`,
      `  --ada-cat-${id}-grad-a: ${c.grad[0]};`,
      `  --ada-cat-${id}-grad-b: ${c.grad[1]};`,
    ];
  });
const shadowVars = (th) => Object.entries(shadows[th]).map(([k, v]) => `  --ada-shadow-${k}: ${v};`);
const glassVars = (th) =>
  Object.entries(glass[th]).map(
    ([k, v]) => `  --ada-glass-${kebab(k)}: ${typeof v === "string" ? v : glassRgba(v)};`,
  );
const themeBlock = (th) =>
  [...colorVars(th), ...catVars(th), ...shadowVars(th), ...glassVars(th), `  color-scheme: ${th};`].join(
    "\n",
  );
const px = (n) => `${n}px`;
const bez = (a) => `cubic-bezier(${a.join(", ")})`;

const roleVars = (plat) =>
  Object.entries(type).flatMap(([k, v]) => {
    const s = v[plat];
    const n = kebabRole(k);
    return [`  --ada-type-${n}-size: ${px(s.size)};`, `  --ada-type-${n}-line: ${px(s.line)};`];
  });
const typeClasses = Object.entries(type).map(([k, v]) => {
  const n = kebabRole(k);
  const s = v.mobile;
  const fam = s.role === "display" ? "display" : "sans";
  return `.ada-t-${n} { font-family: var(--ada-font-${fam}); font-weight: ${s.weight}; font-size: var(--ada-type-${n}-size); line-height: var(--ada-type-${n}-line); letter-spacing: ${s.tracking}em;${s.caps ? " text-transform: uppercase;" : ""}${s.tabular ? " font-variant-numeric: tabular-nums lining-nums; font-feature-settings: 'tnum' 1, 'lnum' 1;" : ""} }`;
});

const out = `/* GENERATED from src/tokens.ts by scripts/build-css.mjs. Do not edit by hand. */
/* Usage (web): @import "tailwindcss"; @import "@ada/tokens/tokens.css";  Theme switch: <html data-theme="dark"> or class="dark". */

:root {
${themeBlock("light")}
  --ada-font-display: var(--font-fraunces, 'Fraunces'), ${fontFamilies.display.web.replace(/^'Fraunces', /, "")};
  --ada-font-sans: var(--font-manrope, 'Manrope'), ${fontFamilies.sans.web.replace(/^'Manrope', /, "")};
${Object.entries(spacing)
  .map(([k, v]) => `  --ada-space-${String(k).replace(".", "_")}: ${px(v)};`)
  .join("\n")}
${Object.entries(radii)
  .map(([k, v]) => `  --ada-radius-${k}: ${px(v)};`)
  .join("\n")}
${Object.entries(zIndex)
  .map(([k, v]) => `  --ada-z-${kebab(k)}: ${v};`)
  .join("\n")}
${Object.entries(motion.duration)
  .map(([k, v]) => `  --ada-dur-${k}: ${v}ms;`)
  .join("\n")}
${Object.entries(motion.easing)
  .map(([k, v]) => `  --ada-ease-${k}: ${bez(v)};`)
  .join("\n")}
${Object.entries(glass.blur)
  .map(([k, v]) => `  --ada-glass-blur-${k}: ${px(v)};`)
  .join("\n")}
  --ada-glass-saturate: ${glass.saturate};
${Object.entries(motion.webSpring)
  .map(([k, v]) => {
    const e = springEasing(v);
    return `  --ada-spring-${k}: ${e.easing};\n  --ada-spring-${k}-dur: ${e.duration}ms;`;
  })
  .join("\n")}
  --ada-reveal-distance: ${px(motion.reveal.distance)};
  --ada-reveal-dur: ${motion.reveal.duration}ms;
  --ada-stagger: ${motion.reveal.stagger}ms;
  --ada-gutter: ${px(layout.gutter.mobile)};
  --ada-content-max: ${px(layout.contentMax)};
  --ada-article-max: ${px(layout.articleMax)};
  --ada-header-h: ${px(layout.headerHeight.mobile)};
${roleVars("mobile")}
}

@media (min-width: ${px(breakpoints.md)}) {
  :root {
    --ada-gutter: ${px(layout.gutter.tablet)};
    --ada-header-h: ${px(layout.headerHeight.desktop)};
${roleVars("web")
  .map((l) => `  ${l}`)
  .join("\n")}
  }
}
@media (min-width: ${px(breakpoints.lg)}) { :root { --ada-gutter: ${px(layout.gutter.desktop)}; } }

/* Dark: explicit choice wins; otherwise follow the OS unless the user forced light. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']):not(.light) {
${themeBlock("dark").replace(/^/gm, "  ")}
  }
}
.dark,
[data-theme='dark'] {
${themeBlock("dark")}
}

@media (prefers-reduced-motion: reduce) {
  :root { --ada-dur-instant: 1ms; --ada-dur-fast: 1ms; --ada-dur-base: 1ms; --ada-dur-slow: 1ms; --ada-dur-page: 1ms; --ada-dur-shimmer: 0ms; --ada-spring-snappy-dur: 1ms; --ada-spring-bouncy-dur: 1ms; --ada-spring-soft-dur: 1ms; --ada-spring-liquid-dur: 1ms; --ada-reveal-dur: 1ms; --ada-reveal-distance: 0px; --ada-stagger: 0ms; }
}

/* Type role classes (responsive through the variables above). */
${typeClasses.join("\n")}

/* ---------- Tailwind v4 mapping ---------- */
@custom-variant dark (&:where(.dark, .dark *, [data-theme='dark'], [data-theme='dark'] *));

@theme inline {
${Object.keys(colors.light)
  .filter((k) => !/^(overlay|imageScrim)$/.test(k))
  .map((k) => `  --color-${kebab(k)}: var(--ada-${kebab(k)});`)
  .join("\n")}
  --color-overlay: var(--ada-overlay);
  --color-image-scrim: var(--ada-image-scrim);
${categoryIds.flatMap((id) => [`  --color-cat-${id}: var(--ada-cat-${id});`, `  --color-cat-${id}-on: var(--ada-cat-${id}-on);`, `  --color-cat-${id}-soft: var(--ada-cat-${id}-soft);`, `  --color-cat-${id}-soft-text: var(--ada-cat-${id}-soft-text);`]).join("\n")}
  --font-display: var(--ada-font-display);
  --font-sans: var(--ada-font-sans);
${Object.entries(breakpoints)
  .map(([k, v]) => `  --breakpoint-${k === "xxl" ? "2xl" : k}: ${px(v)};`)
  .join("\n")}
  --spacing: 0.25rem;
${Object.entries(radii)
  .map(([k, v]) => `  --radius-${k === "xxl" ? "2xl" : k}: ${px(v)};`)
  .join("\n")}
${Object.keys(shadows.light)
  .filter((k) => k !== "e0")
  .map((k) => `  --shadow-${k}: var(--ada-shadow-${k});`)
  .join("\n")}
${Object.entries(motion.easing)
  .map(([k, v]) => `  --ease-${k}: ${bez(v)};`)
  .join("\n")}
  --animate-shimmer: ada-shimmer var(--ada-dur-shimmer) linear infinite;
  --animate-pill-in: ada-pill-in var(--ada-dur-slow) var(--ada-ease-emphasized) both;
  --animate-sheet-up: ada-sheet-up var(--ada-dur-slow) var(--ada-ease-emphasized) both;
}

@keyframes ada-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
@keyframes ada-pill-in { from { opacity: 0; transform: translate(-50%, -12px) scale(0.92); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
@keyframes ada-sheet-up { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }

/* Shared primitives that must not depend on utility classes. */
.ada-skeleton { background: linear-gradient(90deg, var(--ada-skeleton-base) 25%, var(--ada-skeleton-highlight) 50%, var(--ada-skeleton-base) 75%); background-size: 200% 100%; animation: ada-shimmer var(--ada-dur-shimmer) linear infinite; border-radius: var(--ada-radius-sm); }
:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible { outline: 2px solid var(--ada-focus-ring); outline-offset: 2px; border-radius: inherit; }
@media (prefers-reduced-motion: reduce) { .ada-skeleton { animation: none; } }
`;
fs.writeFileSync(new URL("../src/tokens.css", import.meta.url), out);
console.log("tokens.css written", out.split("\n").length, "lines");
