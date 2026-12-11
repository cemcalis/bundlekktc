// Damped-spring sampler -> CSS `linear()` easing. Pure (no imports) so the CSS generator, the web runtime
// (lib/motion) and tests can all use it. Spring params follow reanimated/motion (stiffness, damping, mass).
export interface SpringParams {
  stiffness: number;
  damping: number;
  mass: number;
}

export interface SpringEasing {
  /** CSS `linear(...)` easing string (0 -> 1, may overshoot above 1). */
  easing: string;
  /** Settle time in ms (animation-duration to pair with `easing`). */
  duration: number;
  /** Peak overshoot above 1 (0 when critically/over-damped). */
  overshoot: number;
}

/** Position of a unit-step response at time t (seconds). */
export function springAt(p: SpringParams, t: number): number {
  const w0 = Math.sqrt(p.stiffness / p.mass);
  const zeta = p.damping / (2 * Math.sqrt(p.stiffness * p.mass));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  if (zeta === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = -w0 * (zeta - s);
  const r2 = -w0 * (zeta + s);
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

/** Sample a spring into a `linear()` easing; settles when |1-x| < 0.002 for good. */
export function springEasing(p: SpringParams, points = 48): SpringEasing {
  let settle = 0.05;
  for (let t = 0.05; t < 4; t += 0.01) if (Math.abs(1 - springAt(p, t)) > 0.002) settle = t + 0.01;
  const stops: string[] = [];
  let peak = 1;
  for (let i = 0; i <= points; i++) {
    const v = springAt(p, (settle * i) / points);
    peak = Math.max(peak, v);
    stops.push(i === points ? "1" : String(Math.round(v * 1000) / 1000));
  }
  return {
    easing: `linear(${stops.join(", ")})`,
    duration: Math.round(settle * 1000),
    overshoot: Math.round((peak - 1) * 1000) / 1000,
  };
}
