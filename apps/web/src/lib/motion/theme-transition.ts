import { prefersReducedMotion } from "./reduced";

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

/**
 * Run a theme change inside a circular reveal that grows from the control (`origin` = click point).
 * Falls back to an instant change when View Transitions are unsupported or reduced motion is on.
 * The expanding clip-path is a one-off ~600 ms paint; everything else in the page stays untouched.
 */
export function withThemeTransition(apply: () => void, origin?: { x: number; y: number }) {
  const doc = document as VTDocument;
  if (!doc.startViewTransition || prefersReducedMotion()) {
    apply();
    return;
  }
  const root = document.documentElement;
  const x = origin?.x ?? innerWidth / 2;
  const y = origin?.y ?? 0;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.style.setProperty("--vt-x", `${x}px`);
  root.style.setProperty("--vt-y", `${y}px`);
  root.style.setProperty("--vt-r", `${Math.ceil(r)}px`);
  root.classList.add("ada-theme-vt");
  const t = doc.startViewTransition(apply);
  const clean = () => root.classList.remove("ada-theme-vt");
  t.finished.then(clean, clean);
}
