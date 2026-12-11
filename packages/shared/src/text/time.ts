const DAY = 86_400_000;

function dateTr(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(d);
}

function dayKey(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
}

/**
 * Turkish relative time: az önce, 5 dk, 2 sa, dün, 3 gün, then a full date.
 * Day boundaries use the given IANA zone (default Europe/Nicosia).
 */
export function relativeTimeTr(
  input: Date | string | number,
  now: Date | string | number = Date.now(),
  timeZone = "Europe/Nicosia",
): string {
  const d = new Date(input);
  const n = new Date(now);
  const diff = n.getTime() - d.getTime();
  if (Number.isNaN(diff)) return "";
  if (diff < 60_000) return "az önce"; // also covers slightly-future timestamps
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} dk`;
  if (diff < DAY) return `${Math.floor(diff / 3_600_000)} sa`;
  const today = Date.parse(`${dayKey(n, timeZone)}T00:00:00Z`);
  const then = Date.parse(`${dayKey(d, timeZone)}T00:00:00Z`);
  const days = Math.round((today - then) / DAY);
  if (days <= 1) return "dün";
  if (days < 7) return `${days} gün`;
  return dateTr(d, timeZone);
}
