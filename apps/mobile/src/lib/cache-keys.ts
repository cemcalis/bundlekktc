/**
 * TanStack Query key factory. Keys are plain JSON-serialisable tuples; params are normalised
 * (undefined/null/"" dropped, keys sorted) so equal queries always share a cache entry, and
 * `stableKey` gives the same string for SQLite snapshot keys.
 */
export type Params = Record<string, string | number | boolean | null | undefined>;

export function normalizeParams(p?: Params): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!p) return out;
  for (const k of Object.keys(p).sort()) {
    const v = p[k];
    if (v === undefined || v === null || v === "") continue;
    out[k] = v;
  }
  return out;
}

export function stableKey(parts: readonly (string | Params | undefined)[]): string {
  return parts
    .map((p) =>
      typeof p === "string" || p === undefined
        ? (p ?? "")
        : Object.entries(normalizeParams(p))
            .map(([k, v]) => `${k}=${v}`)
            .join("&"),
    )
    .filter((s) => s !== "")
    .join(":");
}

export const qk = {
  config: () => ["config"] as const,
  home: (p?: Params) => ["home", normalizeParams(p)] as const,
  stories: (scope: string, p?: Params) => ["stories", scope, normalizeParams(p)] as const,
  story: (ref: string) => ["story", ref] as const,
  article: (ref: string) => ["article", ref] as const,
  search: (q: string, p?: Params) => ["search", q.trim(), normalizeParams(p)] as const,
  suggest: (q: string) => ["suggest", q.trim()] as const,
  sources: (p?: Params) => ["sources", normalizeParams(p)] as const,
  topics: () => ["topics"] as const,
  digest: (date: string, edition: string) => ["digest", date, edition] as const,
  service: (kind: string, p?: Params) => ["service", kind, normalizeParams(p)] as const,
  device: {
    all: () => ["device"] as const,
    follows: () => ["device", "follows"] as const,
    mutes: () => ["device", "mutes"] as const,
    bookmarks: () => ["device", "bookmarks"] as const,
    history: () => ["device", "history"] as const,
  },
  local: {
    saved: () => ["local", "saved"] as const,
    history: () => ["local", "history"] as const,
    prefs: () => ["local", "prefs"] as const,
  },
} as const;

/** SQLite snapshot ids (one row each; see data/snapshots). */
export const snapshotKey = {
  home: (p?: Params) => stableKey(["home", p]),
  digest: (edition: string) => stableKey(["digest", edition]),
  service: (kind: string, p?: Params) => stableKey(["service", kind, p]),
};
