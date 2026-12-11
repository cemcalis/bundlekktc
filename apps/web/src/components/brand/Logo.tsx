import { brand, brandLogo, brandLogoLayout } from "@ada/shared";
import { useId } from "react";

/**
 * Brand logo for the web. Inline SVG (no request, crisp at any size, follows the theme tokens through CSS variables).
 * Geometry comes from the generated `brandLogo` (scripts/build-brand-assets.mjs): the symbol is name-independent, the
 * wordmark is outlined from `brand.name`. Colors: dome = brand-soft-text, wave = accent, wordmark = text-1 (all tokens).
 * Usage rules: docs/BRAND.md. Do not recolor, stretch or add effects.
 */
const S = brandLogo.symbol;

type Tone = "color" | "mono";
type SymbolProps = {
  /** Optical size: heavier line + wider gap, use for rendered sizes <= 32 px. */
  small?: boolean;
  /** Single colour (currentColor) for use on photos, in print-like contexts and on tinted backgrounds. */
  tone?: Tone;
  /** Entrance animation (dome rises, swell sweeps in). transform + opacity only, off under prefers-reduced-motion. */
  animated?: boolean;
};

const DOME = "var(--ada-brand-soft-text)";
const WAVE = "var(--ada-accent)";
const WORD = "var(--ada-text-1)";

const ANIM_CSS = `
@keyframes ada-logo-rise{from{opacity:0;transform:translateY(10%)}to{opacity:1;transform:none}}
@keyframes ada-logo-sweep{from{opacity:0;transform:scaleX(.6)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:no-preference){
.ada-logo-dome{transform-box:fill-box;transform-origin:50% 100%;animation:ada-logo-rise 700ms cubic-bezier(.2,.8,.2,1) both}
.ada-logo-wave{transform-box:fill-box;transform-origin:0 50%;animation:ada-logo-sweep 800ms 140ms cubic-bezier(.2,.8,.2,1) both}
}`;

/** The two shapes of the symbol in design space (512 box). Wrap in an <svg> with the right viewBox. */
function SymbolShapes({ small, tone = "color", animated }: SymbolProps) {
  const v = small ? S.small : S.regular;
  const maskId = `ada-m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const dome = tone === "mono" ? "currentColor" : DOME;
  const wave = tone === "mono" ? "currentColor" : WAVE;
  return (
    <>
      {animated ? (
        <defs>
          <style>{ANIM_CSS}</style>
        </defs>
      ) : null}
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="560">
        <rect width="512" height="560" fill="white" />
        <path
          d={S.wave}
          fill="none"
          stroke="black"
          strokeWidth={v.stroke + v.gap * 2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </mask>
      <path
        className={animated ? "ada-logo-dome" : undefined}
        d={S.dome}
        fill={dome}
        mask={`url(#${maskId})`}
      />
      <path
        className={animated ? "ada-logo-wave" : undefined}
        d={S.wave}
        fill="none"
        stroke={wave}
        strokeWidth={v.stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  );
}

type CommonProps = {
  className?: string;
  /** Accessible name. Omit (or pass "") when the logo sits inside a labelled link/button (it is then aria-hidden). */
  title?: string;
};

/** The symbol alone (app-icon glyph). Size it with className (e.g. `size-8`); aspect ratio is fixed. */
export function LogoMark({ className, title, ...p }: CommonProps & SymbolProps) {
  const [x, y, w, h] = (p.small ? S.small : S.regular).bbox;
  return (
    <svg
      viewBox={`${x} ${y} ${w} ${h}`}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <SymbolShapes {...p} />
    </svg>
  );
}

/** Symbol + outlined wordmark. `stacked` puts the wordmark under the symbol. Height-driven: `h-9 w-auto`. */
export function LogoLockup({
  className,
  title,
  stacked = false,
  tone = "color",
  animated,
}: CommonProps & { stacked?: boolean; tone?: Tone; animated?: boolean }) {
  const W = brandLogo.wordmark;
  const lay = brandLogoLayout(stacked);
  const word = tone === "mono" ? "currentColor" : WORD;
  return (
    <svg
      viewBox={`0 0 ${lay.width} ${lay.height}`}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <g transform={`translate(${lay.symbolX} ${lay.symbolY})`}>
        <SymbolShapes tone={tone} animated={animated} />
      </g>
      <path
        transform={`translate(${lay.wordmark.x} ${lay.wordmark.y}) scale(${lay.wordmark.scale})`}
        d={W.d}
        fill={word}
      />
    </svg>
  );
}

/** Convenience: the lockup labelled with the brand name (use once per page, e.g. the footer). */
export function BrandLogo(props: Omit<CommonProps, "title"> & { stacked?: boolean; tone?: Tone }) {
  return <LogoLockup {...props} title={brand.name} />;
}
