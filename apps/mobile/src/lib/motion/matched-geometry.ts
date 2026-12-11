import type { ComponentRef } from "react";
import { useSyncExternalStore } from "react";
import type { View } from "react-native";

/**
 * Matched-geometry store for the card -> Story hero transition.
 *
 * Reanimated 4.7 ships `SharedTransitionBoundary`, but shared element transitions sit behind the static
 * feature flag `ENABLE_SHARED_ELEMENT_TRANSITIONS` (needs a native rebuild: not in Expo Go, not on web)
 * and are not wired to native-stack screens. So the card records its image rectangle on press (window
 * coordinates) and `HeroTransitionHost` (components/HeroTransition.tsx, mounted above the Stack) animates
 * a clone of the photo from that rect to the Story hero rect with transforms only, then crossfades into
 * the real hero. Works the same on iOS, Android and web; with reduced motion the clone never starts and
 * the Stack's plain fade is all that plays.
 */
export interface Origin {
  x: number;
  y: number;
  width: number;
  height: number;
  at: number;
}

/** What the clone paints: the card's own image (same URL, so it is already cached). */
export interface HeroMeta {
  uri: string;
  /** Intrinsic size: the clone needs the aspect ratio to crop exactly like `contentFit="cover"`. */
  width: number;
  height: number;
  color: string | null;
}

export interface HeroTransition {
  /** Unique per start; remounts the clone when a second card is tapped mid-flight. */
  seq: number;
  id: string;
  origin: Origin;
  meta: HeroMeta;
  /** True once the Story hero has laid out underneath (the clone may fade out when it has landed). */
  ready: boolean;
}

const origins = new Map<string, Origin>();
let active: HeroTransition | null = null;
let seq = 0;
let navigating = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

/**
 * Records the image rect of `id`; with `meta` it also starts the hero transition. `then` runs (once) after
 * the clone has had a frame to mount, so navigation work never starves it (JS is busy mounting the Story
 * screen right after a push). Falls back after 120 ms if the native measure never answers.
 */
export function rememberOrigin(
  id: string,
  view: ComponentRef<typeof View> | null,
  meta?: HeroMeta,
  then?: () => void,
): void {
  if (then && navigating) return; // double tap while the first push is pending
  let done = false;
  if (then) navigating = true;
  const go = () => {
    if (done) return;
    done = true;
    navigating = false;
    then?.();
  };
  if (!view || !then) {
    measure(id, view, meta);
    go();
    return;
  }
  setTimeout(go, 120);
  measure(id, view, meta, () => setTimeout(go, 24));
}

function measure(id: string, view: ComponentRef<typeof View> | null, meta?: HeroMeta, after?: () => void) {
  view?.measureInWindow((x, y, width, height) => {
    if (width > 0 && height > 0) {
      const origin = { x, y, width, height, at: Date.now() };
      origins.set(id, origin);
      if (meta) {
        seq += 1;
        active = { seq, id, origin, meta, ready: false };
        emit();
      }
    }
    after?.();
  });
}

/** One-shot: returns and clears the recorded rect for `id` if it is fresh. */
export function takeOrigin(id: string | undefined): Origin | null {
  if (!id) return null;
  const o = origins.get(id);
  origins.delete(id);
  return o && Date.now() - o.at < 4000 ? o : null;
}

/** The Story hero for `id` is laid out: the clone may crossfade away once it has landed. */
export function signalHeroReady(id: string | undefined): void {
  if (!id || !active || active.id !== id || active.ready) return;
  active = { ...active, ready: true };
  emit();
}

/** Ends the transition `s` (no-op when a newer one replaced it). */
export function endHero(s: number): void {
  if (active?.seq !== s) return;
  active = null;
  emit();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const useHeroTransition = (): HeroTransition | null =>
  useSyncExternalStore(
    subscribe,
    () => active,
    () => null,
  );

/** Pure geometry (unit-tested): `cover` size of an image of aspect `ar` inside a w x h box. */
export function coverSize(w: number, h: number, ar: number): { width: number; height: number } {
  return w / h > ar ? { width: w, height: w / ar } : { width: h * ar, height: h };
}

export interface HeroGeometry {
  /** Outer clip: scale from origin box to target box (1 at rest). */
  a0: number;
  b0: number;
  /** Centre offset from target to origin. */
  dx: number;
  dy: number;
  /** Inner image: laid out at its cover size inside the target; uniform scale at start (1 at rest). */
  su: number;
  /** Inner image box (cover size inside the target). */
  cover: { width: number; height: number };
}

/**
 * Transform-only matched geometry: the outer clip animates its scale from the origin box to the target
 * box while the inner image counter-scales so its net scale stays UNIFORM (no stretching) and equals
 * `cover` crop at both ends.
 */
export function heroGeometry(
  origin: Origin,
  target: { x: number; y: number; width: number; height: number },
  imageAspect: number,
): HeroGeometry {
  const cover = coverSize(target.width, target.height, imageAspect);
  const co = coverSize(origin.width, origin.height, imageAspect);
  return {
    a0: origin.width / target.width,
    b0: origin.height / target.height,
    dx: origin.x + origin.width / 2 - (target.x + target.width / 2),
    dy: origin.y + origin.height / 2 - (target.y + target.height / 2),
    su: co.width / cover.width,
    cover,
  };
}
