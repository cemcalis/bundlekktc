/** `[tr, en]` pairs: Turkish is the source of truth, English must exist for every key. */
export type Pair = readonly [tr: string, en: string];
export type Entries = Record<string, Pair>;

export function split(entries: Entries): { tr: Record<string, string>; en: Record<string, string> } {
  const tr: Record<string, string> = {};
  const en: Record<string, string> = {};
  for (const [k, [a, b]] of Object.entries(entries)) {
    tr[k] = a;
    en[k] = b;
  }
  return { tr, en };
}
