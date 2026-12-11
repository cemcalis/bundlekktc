/** When may the live 3D scene run? Pure so it can be tested; the Blender still is the fallback for every "no". */
export interface Env3D {
  reducedMotion: boolean;
  moreContrast: boolean;
  saveData: boolean;
  deviceMemory?: number;
  easy: boolean;
  batteryLow: boolean;
  hidden: boolean;
}

export type Gate = { ok: true } | { ok: false; reason: string };

export function gate3D(e: Env3D): Gate {
  if (e.easy) return { ok: false, reason: "easy-mode" };
  if (e.reducedMotion) return { ok: false, reason: "reduced-motion" };
  if (e.moreContrast) return { ok: false, reason: "more-contrast" };
  if (e.saveData) return { ok: false, reason: "save-data" };
  if (e.deviceMemory !== undefined && e.deviceMemory <= 2) return { ok: false, reason: "low-memory" };
  if (e.batteryLow) return { ok: false, reason: "battery-saver" };
  return { ok: true };
}

type NavExtra = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
  getBattery?: () => Promise<{ charging: boolean; level: number }>;
};

export async function readEnv3D(): Promise<Env3D> {
  const n = navigator as NavExtra;
  const mq = (q: string) => matchMedia(q).matches;
  let batteryLow = false;
  try {
    const b = await n.getBattery?.();
    batteryLow = !!b && !b.charging && b.level <= 0.2;
  } catch {
    /* no Battery API (Safari, Firefox): treat as fine */
  }
  return {
    reducedMotion: mq("(prefers-reduced-motion: reduce)"),
    moreContrast: mq("(prefers-contrast: more)"),
    saveData: !!n.connection?.saveData,
    deviceMemory: n.deviceMemory,
    // attribute (set before paint on normal pages) or the cookie itself (the bare 404 page has no pre-paint script)
    easy: document.documentElement.dataset.easy === "1" || /(?:^|; )ada-easy=1/.test(document.cookie),
    batteryLow,
    hidden: document.hidden,
  };
}
