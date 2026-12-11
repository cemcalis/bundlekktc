/**
 * Maps a physical key press to a Kelime letter (or null).
 * The Turkish rule I -> ı only applies on a Turkish page: an English page with a US keyboard and Shift/Caps held
 * expects "I" to mean i. Turkish layouts already deliver "ı" and "İ" explicitly in the unshifted/shifted case.
 */
import { normalizeKelime } from "@/lib/shared-full";

export function keyToLetter(key: string, turkishPage: boolean): string | null {
  if (key.length !== 1) return null;
  if (key === "I") return turkishPage ? "ı" : "i";
  const l = normalizeKelime(key);
  return l.length === 1 ? l : null;
}
