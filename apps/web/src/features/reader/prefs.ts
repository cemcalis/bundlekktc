"use client";

import { useSyncExternalStore } from "react";

/** Reader typography preferences, persisted per browser (localStorage; session-only when storage is blocked). */
export interface ReaderPrefs {
  /** 0..4 -> 16, 18, 20, 22, 25 px */
  size: number;
  face: "serif" | "sans";
  width: "narrow" | "normal" | "wide";
  /** line height step 0..2 -> 1.5, 1.65, 1.85 */
  leading: number;
}

export const DEFAULT_READER_PREFS: ReaderPrefs = { size: 1, face: "serif", width: "normal", leading: 1 };
export const READER_SIZES = [16, 18, 20, 22, 25] as const;
export const READER_LEADING = [1.5, 1.65, 1.85] as const;
export const READER_WIDTHS = { narrow: "34rem", normal: "42rem", wide: "52rem" } as const;
const KEY = "ada-reader-prefs";

export function sanitizeReaderPrefs(raw: unknown): ReaderPrefs {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<
    Record<keyof ReaderPrefs, unknown>
  >;
  const int = (v: unknown, max: number, d: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : d;
  const d = DEFAULT_READER_PREFS;
  return {
    size: int(o.size, READER_SIZES.length - 1, d.size),
    leading: int(o.leading, READER_LEADING.length - 1, d.leading),
    face: o.face === "sans" || o.face === "serif" ? o.face : d.face,
    width: o.width === "narrow" || o.width === "wide" || o.width === "normal" ? o.width : d.width,
  };
}

let cache: ReaderPrefs | null = null;
const listeners = new Set<() => void>();

function load(): ReaderPrefs {
  if (cache) return cache;
  try {
    cache = sanitizeReaderPrefs(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    cache = DEFAULT_READER_PREFS;
  }
  return cache;
}

export function setReaderPrefs(patch: Partial<ReaderPrefs> | "reset") {
  cache = sanitizeReaderPrefs(patch === "reset" ? {} : { ...load(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* session-only */
  }
  for (const l of listeners) l();
}

export function useReaderPrefs(): ReaderPrefs {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    load,
    () => DEFAULT_READER_PREFS,
  );
}
