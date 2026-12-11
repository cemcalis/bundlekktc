import { motion, type SpringEasing, springEasing } from "@ada/tokens";
import { prefersReducedMotion } from "./reduced";

export type SpringName = keyof typeof motion.webSpring;

const cache = new Map<SpringName, SpringEasing>();

/** `linear()` easing + settle time for a named spring (same numbers the CSS variables `--ada-spring-*` carry). */
export function spring(name: SpringName): SpringEasing {
  let e = cache.get(name);
  if (!e) {
    e = springEasing(motion.webSpring[name]);
    cache.set(name, e);
  }
  return e;
}

/**
 * Web Animations helper: animate `el` with a named spring. Transform/opacity keyframes only (compositor).
 * Reduced motion: jumps to the final keyframe. Returns the Animation (or null when skipped).
 */
export function animateSpring(
  el: HTMLElement,
  keyframes: Keyframe[],
  name: SpringName = "snappy",
  options: { delay?: number; fill?: FillMode } = {},
): Animation | null {
  const last = keyframes[keyframes.length - 1];
  if (prefersReducedMotion() || typeof el.animate !== "function") {
    if (last) Object.assign(el.style, last);
    return null;
  }
  const s = spring(name);
  return el.animate(keyframes, {
    duration: s.duration,
    easing: s.easing,
    delay: options.delay ?? 0,
    fill: options.fill ?? "both",
  });
}
