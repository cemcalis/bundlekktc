# @ada/tokens

Source-only design tokens for Ada (web CSS, Tailwind v4, React Native, satori cards). Visual spec: `docs/DESIGN.md`; living reference: `docs/design/styleguide.html`.

| File | Purpose |
|---|---|
| `src/tokens.ts` | **Single source of truth**, `as const`: `palette`, `colors.{light,dark}`, `categoryColors`, `spacing`, `radii`, `breakpoints`, `layout`, `fontFamilies`, `nativeFonts`, `type` (web + mobile), `shadows`, `zIndex`, `motion`, `haptics`, `icons`. |
| `src/tokens.css` | GENERATED. CSS variables (`--ada-*`) for `:root`, `.dark` / `[data-theme=dark]` and the OS preference, type-role classes (`.ada-t-card-title`), Tailwind v4 `@theme inline` mapping and `@custom-variant dark`, skeleton + focus-ring primitives. |
| `src/native.ts` | RN-friendly: `nativeColors`, `textStyle(role)`, `shadow(level, theme)`, `imageScrim`, `hitSlop`, `nativeFontKeys`. |
| `src/index.ts` | Re-exports everything. |
| `scripts/build-css.mjs` | `node packages/design-tokens/scripts/build-css.mjs` regenerates `tokens.css` (run after every token edit). |
| `scripts/contrast.mjs` | WCAG checker (154 pairs, exits 1 on failure; `--md` prints the table). |

## Usage

Web (Tailwind v4, `apps/web/app/globals.css`):
```css
@import "tailwindcss";
@import "@ada/tokens/tokens.css";
```
```tsx
<article className="bg-surface text-text-1 border border-border rounded-lg shadow-e1">
  <h2 className="font-display ada-t-card-title">Başlık</h2>
</article>
```
Set `<html data-theme="light|dark">` (inline script, no flash). Fonts: `next/font/local` with variables `--font-fraunces` and `--font-manrope` (see DESIGN.md section 4).

Native:
```ts
import { nativeColors, textStyle, shadow, spacing, radii, motion } from '@ada/tokens';
const c = nativeColors[useColorScheme() === 'dark' ? 'dark' : 'light'];
const title = { ...textStyle('cardTitle'), color: c.text1 };
```
Register fonts under the `nativeFonts` keys (`@expo-google-fonts/fraunces`, `@expo-google-fonts/manrope`).

Node/satori: Node >= 22.18 strips TypeScript types natively, so `import * as T from '.../tokens.ts'` works in scripts (used by `scripts/*.mjs`, the brand builder and the social card prototype). Do not import `index.ts` from plain Node (extensionless relative import); import `tokens.ts` directly.

## Rules
- App code never contains hex colors, raw px spacing/radii or font names; use tokens (a repo check greps for stray hex).
- Change a color: edit `tokens.ts`, run `contrast.mjs` (must pass) and `build-css.mjs`, rebuild the styleguide.
- Red (`breaking`) is only for breaking news, alerts and destructive actions.

## Type check (proof)
`npx tsc --noEmit -p <tmp tsconfig including src/**/*.ts>` with TypeScript 6.0.3, `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`: passes.
