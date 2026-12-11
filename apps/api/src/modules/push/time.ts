import { KKTC_TIME_ZONE } from "@ada/shared";

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: KKTC_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export interface LocalClock {
  /** KKTC civil date YYYY-MM-DD (the `notification_log.local_day` key). */
  day: string;
  /** minutes since local midnight, DST aware (Intl, no hand-rolled offset). */
  minutes: number;
}

export function localClock(ms: number): LocalClock {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

/** `from`..`to` in KKTC wall-clock time, wrapping over midnight (23:00-07:00). from === to means no quiet window. */
export function inQuietHours(ms: number, q: { enabled: boolean; from: string; to: string }): boolean {
  if (!q.enabled) return false;
  const from = toMin(q.from);
  const to = toMin(q.to);
  if (from === to) return false;
  const m = localClock(ms).minutes;
  return from < to ? m >= from && m < to : m >= from || m < to;
}
