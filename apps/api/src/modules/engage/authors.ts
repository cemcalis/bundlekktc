import { type Author, foldTr, slugifyTr } from "@ada/shared";
import type { AdaDb } from "../../db";

/** Bylines that name a desk or a CMS user, not a person: never offered as "authors". */
const GENERIC = new Set([
  "admin",
  "administrator",
  "editor",
  "editoer",
  "haber-merkezi",
  "haber-servisi",
  "haber-masasi",
  "ajans",
  "iha",
  "dha",
  "aa",
  "anka",
  "web-editoru",
  "yayin-editoru",
  "genel-yayin-yonetmeni",
  "news-desk",
  "staff",
  "staff-reporter",
  "newsroom",
  "wire",
  "reuters",
  "ap",
  "afp",
]);

interface Row {
  key: string;
  name: string;
  source_id: string;
  source_name: string;
  n: number;
  last: string;
}

const toAuthor = (r: Row): Author => ({
  key: r.key,
  name: r.name,
  sourceId: r.source_id,
  sourceName: r.source_name,
  articleCount: r.n,
  lastPublishedAt: r.last,
  path: `/yazar/${r.key}`,
});

export const authorPath = (key: string) => `/yazar/${key}`;

const isPerson = (r: Row) =>
  !GENERIC.has(r.key) && r.key !== slugifyTr(r.source_name, 60) && foldTr(r.name).includes(" ");

/** Authors by byline, most active first. `q` matches the folded byline by substring. */
export function listAuthors(sqlite: AdaDb["sqlite"], q: string | undefined, limit: number): Author[] {
  const params: unknown[] = [];
  let like = "";
  if (q?.trim()) {
    like = "AND a.author_key LIKE ? ESCAPE '\\'";
    params.push(`%${slugifyTr(q, 60).replace(/[%_\\]/g, "\\$&")}%`);
  }
  const rows = sqlite
    .prepare(
      `SELECT a.author_key AS key, a.author AS name, a.source_id, src.name AS source_name,
              COUNT(*) AS n, MAX(a.published_at) AS last
       FROM articles a JOIN sources src ON src.id = a.source_id
       WHERE a.state = 'visible' AND a.author_key IS NOT NULL ${like}
       GROUP BY a.author_key ORDER BY n DESC, last DESC LIMIT ?`,
    )
    .all(...params, limit * 4) as Row[];
  return rows.filter(isPerson).slice(0, limit).map(toAuthor);
}

export function getAuthor(sqlite: AdaDb["sqlite"], key: string): Author | null {
  const r = sqlite
    .prepare(
      `SELECT a.author_key AS key, a.author AS name, a.source_id, src.name AS source_name,
              COUNT(*) AS n, MAX(a.published_at) AS last
       FROM articles a JOIN sources src ON src.id = a.source_id
       WHERE a.state = 'visible' AND a.author_key = ? GROUP BY a.author_key`,
    )
    .get(key) as Row | undefined;
  return r && !GENERIC.has(r.key) ? toAuthor(r) : null;
}
