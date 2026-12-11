import { articlePath, type CategorySlug, parseSlugId, slugifyTr, storyPath } from "@ada/shared";
import { newShortId } from "../../db/util";
import type { ModuleDeps } from "../images/deps";

/** Fresh 8-char [0-9a-z] id that is unused in the table (the DB unique index stays the last line of defence). */
export function uniqueShortId(deps: Pick<ModuleDeps, "db">, table: "articles" | "stories"): string {
  const stmt = deps.db.sqlite.prepare(`SELECT 1 FROM ${table} WHERE short_id = ?`);
  for (let i = 0; i < 25; i++) {
    const id = newShortId();
    if (!stmt.get(id)) return id;
  }
  throw new Error(`could not allocate a unique short id for ${table}`);
}

export const SLUG_FALLBACK = "haber";
/** ASCII slug of a headline (ı -> i, İ -> i, ş -> s ...), at most 80 chars, never empty. */
export function slugFor(title: string): string {
  return slugifyTr(title, 80) || SLUG_FALLBACK;
}
/** Slugs are immutable once published: keep the stored one, only derive a slug for new rows. */
export function assignSlug(existing: string | null | undefined, title: string): string {
  return existing && existing.length > 0 ? existing : slugFor(title);
}

export type CanonicalDecision =
  | { action: "ok"; path: string }
  | { action: "redirect"; status: 301; location: string }
  | { action: "gone" }
  | { action: "not_found" };

interface PageRow {
  short_id: string;
  slug: string;
  category: string;
  state: string;
  merged_into?: string | null;
}

/**
 * Decide what the web app must answer for a request to an article/story page. Lookup is by short id
 * only: a wrong or outdated slug (or category) 301s to the canonical path; hidden / taken-down items
 * are 410; merged stories 301 to the surviving story; unknown ids 404.
 *
 * `segment` is the last path segment (`{slug}-{shortId}`), `category` the first one (articles only).
 */
export function decideCanonical(
  deps: Pick<ModuleDeps, "db">,
  kind: "article" | "story",
  req: { segment: string; category?: string },
): CanonicalDecision {
  const parsed = parseSlugId(req.segment.toLowerCase());
  if (!parsed) return { action: "not_found" };
  const sq = deps.db.sqlite;
  const row = (
    kind === "article"
      ? sq
          .prepare("SELECT short_id, slug, category, state FROM articles WHERE short_id = ?")
          .get(parsed.shortId)
      : sq
          .prepare("SELECT short_id, slug, category, state, merged_into FROM stories WHERE short_id = ?")
          .get(parsed.shortId)
  ) as PageRow | undefined;
  if (!row) return { action: "not_found" };
  if (row.state === "hidden" || row.state === "taken_down") return { action: "gone" };
  if (kind === "story" && row.state === "merged" && row.merged_into) {
    const target = sq
      .prepare("SELECT short_id, slug, state FROM stories WHERE id = ?")
      .get(row.merged_into) as PageRow | undefined;
    if (target && target.state !== "hidden" && target.state !== "taken_down")
      return { action: "redirect", status: 301, location: storyPath(target.slug, target.short_id) };
    return { action: "gone" };
  }
  const canonical =
    kind === "article"
      ? articlePath(row.category as CategorySlug, row.slug, row.short_id)
      : storyPath(row.slug, row.short_id);
  const requested = kind === "article" ? `/${req.category ?? ""}/${req.segment}` : `/haber/${req.segment}`;
  if (requested !== canonical) return { action: "redirect", status: 301, location: canonical };
  return { action: "ok", path: canonical };
}
