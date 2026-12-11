import { foldTr } from "@ada/shared";
import type Database from "better-sqlite3";
import { shingleSet } from "./shingle";

export interface SuspectPair {
  a: string;
  b: string;
  /** "title" = identical normalised headline, "copy" = same excerpt text (wire copy / repost) */
  why: "title" | "copy";
  titleA: string;
  titleB: string;
}

const BOILER = /^(son dakika|flas|flash|video|foto galeri|canli)\s*[:|.\-–—…]*\s*/;

/** Headline key: folded, boilerplate prefix/suffix removed, punctuation collapsed. */
export function titleKey(title: string): string {
  let t = foldTr(title)
    .replace(/[“”"‘’'`´]/g, "")
    .replace(/\s*[|\-–—]\s*[a-z0-9 .]{3,30}$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  t = t.replace(BOILER, "").trim();
  return t;
}

interface Row {
  id: string;
  story_id: string;
  lang: string;
  t: number;
  title: string;
  excerpt: string;
}

/**
 * Independent, deliberately conservative detector of duplicate STORIES (two visible stories whose articles carry the
 * same normalised headline or the same excerpt text within 48 h). It does not use the pair model, so it can grade it.
 * Used by the eval CLI for before/after counts and by the feed duplication tests.
 */
export function findSuspectDuplicates(
  sqlite: Database.Database,
  o: { sinceIso: string; untilIso?: string },
): SuspectPair[] {
  const rows = (
    sqlite
      .prepare(
        `SELECT a.id, a.story_id, a.lang, a.published_at AS pub, a.title, a.excerpt
         FROM articles a JOIN stories s ON s.id = a.story_id
         WHERE a.state = 'visible' AND s.state = 'visible' AND a.published_at >= ? AND a.published_at <= ?`,
      )
      .all(o.sinceIso, o.untilIso ?? "9999") as (Omit<Row, "t"> & { pub: string })[]
  ).map((r) => ({ ...r, t: Date.parse(r.pub) }));
  const out = new Map<string, SuspectPair>();
  const add = (x: Row, y: Row, why: SuspectPair["why"]) => {
    if (x.story_id === y.story_id || x.lang !== y.lang || Math.abs(x.t - y.t) > 48 * 3_600_000) return;
    const [p, q] = x.story_id < y.story_id ? [x, y] : [y, x];
    const key = `${p.story_id}|${q.story_id}`;
    if (!out.has(key)) out.set(key, { a: p.story_id, b: q.story_id, why, titleA: p.title, titleB: q.title });
  };
  const byTitle = new Map<string, Row[]>();
  for (const r of rows) {
    const k = titleKey(r.title);
    if (k.split(" ").length < 4) continue;
    const l = byTitle.get(k);
    if (l) l.push(r);
    else byTitle.set(k, [r]);
  }
  for (const l of byTitle.values()) {
    if (l.length > 6) continue; // recurring templates ("burc yorumu") are not duplicates
    for (let i = 0; i < l.length; i++)
      for (let j = i + 1; j < l.length; j++) add(l[i] as Row, l[j] as Row, "title");
  }
  const sh = new Map<number, Row[]>();
  const shOf = new Map<string, Set<number>>();
  for (const r of rows) {
    const words = foldTr(r.excerpt)
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    if (words.length < 12) continue;
    const s = shingleSet(words, 3);
    shOf.set(r.id, s);
    for (const h of s) {
      const l = sh.get(h);
      if (l) l.push(r);
      else sh.set(h, [r]);
    }
  }
  const counts = new Map<string, number>();
  const rowOf = new Map(rows.map((r) => [r.id, r]));
  for (const l of sh.values()) {
    if (l.length < 2 || l.length > 12) continue;
    for (let i = 0; i < l.length; i++)
      for (let j = i + 1; j < l.length; j++) {
        const x = l[i] as Row;
        const y = l[j] as Row;
        if (x.story_id === y.story_id) continue;
        const k = x.id < y.id ? `${x.id}|${y.id}` : `${y.id}|${x.id}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
  }
  for (const [k, c] of counts) {
    const [ia, ib] = k.split("|") as [string, string];
    const sa = shOf.get(ia) as Set<number>;
    const sb = shOf.get(ib) as Set<number>;
    const cont = c / Math.min(sa.size, sb.size);
    if (c >= 8 && cont >= 0.8) add(rowOf.get(ia) as Row, rowOf.get(ib) as Row, "copy");
  }
  return [...out.values()];
}
