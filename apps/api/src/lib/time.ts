export interface Clock {
  now(): number;
}
export const systemClock: Clock = { now: () => Date.now() };
/** Fake clock for tests. */
export function fakeClock(start = 0): Clock & { set(t: number): void; advance(ms: number): void } {
  let t = start;
  return {
    now: () => t,
    set: (v) => {
      t = v;
    },
    advance: (ms) => {
      t += ms;
    },
  };
}
export const KKTC_TZ = "Europe/Nicosia";
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
