/** Reader typography (persisted). `size` 0..4 -> 16, 18, 20, 22, 25 pt; `leading` 0..2 -> 1.5, 1.65, 1.85. */
export interface ReaderPrefs {
  size: number;
  face: "serif" | "sans";
  leading: number;
  paper: "auto" | "sepia";
}
export const DEFAULT_READER_PREFS: ReaderPrefs = { size: 1, face: "serif", leading: 1, paper: "auto" };
export const READER_SIZES = [16, 18, 20, 22, 25] as const;
export const READER_LEADING = [1.5, 1.65, 1.85] as const;
export const READER_PREFS_KEY = "ada.reader.prefs";

export function sanitizeReaderPrefs(raw: unknown): ReaderPrefs {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const int = (v: unknown, max: number, d: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : d;
  const d = DEFAULT_READER_PREFS;
  return {
    size: int(o.size, READER_SIZES.length - 1, d.size),
    leading: int(o.leading, READER_LEADING.length - 1, d.leading),
    face: o.face === "sans" || o.face === "serif" ? o.face : d.face,
    paper: o.paper === "sepia" || o.paper === "auto" ? o.paper : d.paper,
  };
}
