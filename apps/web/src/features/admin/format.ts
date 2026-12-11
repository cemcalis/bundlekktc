import type { AdminLang } from "./runtime";

const TZ = "Europe/Nicosia";
const loc = (l: AdminLang) => (l === "en" ? "en-GB" : "tr-TR");

export function fmtDateTime(iso: string | null | undefined, lang: AdminLang): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat(loc(lang), {
    timeZone: TZ,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function fmtDay(iso: string, lang: AdminLang): string {
  return new Intl.DateTimeFormat(loc(lang), {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

export function fmtRel(iso: string | null | undefined, now: number, lang: AdminLang): string {
  if (!iso) return "-";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "-";
  const s = Math.round((t - now) / 1000);
  const abs = Math.abs(s);
  const rtf = new Intl.RelativeTimeFormat(loc(lang), { numeric: "auto" });
  if (abs < 60) return rtf.format(s, "second");
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

/** "14:05" countdown (hours:minutes) for SLA timers; negative `ms` = overdue. */
export function fmtCountdown(iso: string | null | undefined, now: number): { text: string; ms: number } {
  if (!iso) return { text: "-", ms: 0 };
  const ms = new Date(iso).getTime() - now;
  const a = Math.abs(ms);
  const h = Math.floor(a / 3_600_000);
  const m = Math.floor((a % 3_600_000) / 60_000);
  return { text: `${ms < 0 ? "-" : ""}${h}:${String(m).padStart(2, "0")}`, ms };
}

export const fmtNum = (n: number | null | undefined, lang: AdminLang) =>
  n === null || n === undefined ? "-" : new Intl.NumberFormat(loc(lang)).format(n);

export const fmtBytes = (n: number): string =>
  n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : n > 1024 ? `${(n / 1024).toFixed(0)} KB` : `${n} B`;

/** datetime-local value (Nicosia wall time) <-> ISO. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return p.replace(" ", "T");
}

/** Interpret a `datetime-local` string as Europe/Nicosia wall time and return ISO (UTC). */
export function fromLocalInput(v: string): string {
  const [date, time] = v.split("T");
  const guess = new Date(`${date}T${time}:00Z`);
  const shown = toLocalInput(guess.toISOString());
  const diff = new Date(`${shown}:00Z`).getTime() - guess.getTime();
  return new Date(guess.getTime() - diff).toISOString();
}
