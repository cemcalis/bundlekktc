import { foldTr, slugifyTr } from "@ada/shared";
import type { AdaDb } from "../../src/db";
import { newId, newShortId, nowIso, sha256Hex } from "../../src/db/util";

export const BASE = Date.parse("2026-11-26T06:00:00.000Z");

export function addSource(
  h: AdaDb,
  id: string,
  o: { weight?: number; region?: string; kind?: string; reuse?: string; name?: string } = {},
) {
  const now = nowIso(BASE);
  h.sqlite
    .prepare(
      `INSERT OR IGNORE INTO sources (id, name, short_name, region, kind, homepage, enabled, weight, reuse, config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, '{}', ?, ?)`,
    )
    .run(
      id,
      o.name ?? `Kaynak ${id}`,
      o.name ?? id,
      o.region ?? "kktc",
      o.kind ?? "portal",
      `https://${id}.example/`,
      o.weight ?? 0.6,
      o.reuse ?? "snippet+ai+link",
      now,
      now,
    );
}

export interface ArticleSpec {
  source: string;
  title: string;
  excerpt?: string;
  at: number | string;
  region?: string;
  category?: string;
  lang?: string;
  image?: boolean;
  state?: string;
  sensitive?: string | null;
  election?: boolean;
  views?: number;
}

export function addArticle(h: AdaDb, a: ArticleSpec): string {
  const id = newId();
  const t = typeof a.at === "number" ? new Date(a.at).toISOString() : a.at;
  const slug = slugifyTr(a.title) || "haber";
  const url = `https://${a.source}.example/${slug}-${id.slice(-6)}`;
  h.sqlite
    .prepare(
      `INSERT INTO articles (id, short_id, source_id, url, url_hash, slug, category, region, lang, title, title_fold, excerpt, excerpt_fold,
         published_at, fetched_at, state, sensitive_class, election_political, view_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      newShortId(),
      a.source,
      url,
      sha256Hex(url),
      slug,
      a.category ?? "gundem",
      a.region ?? "kktc",
      a.lang ?? "tr",
      a.title,
      foldTr(a.title),
      a.excerpt ?? "",
      foldTr(a.excerpt ?? ""),
      t,
      t,
      a.state ?? "visible",
      a.sensitive ?? null,
      a.election ? 1 : 0,
      a.views ?? 0,
      t,
      t,
    );
  if (a.image) {
    h.sqlite
      .prepare(
        `INSERT INTO article_images (id, article_id, kind, original_url, width, height, allowed, is_primary, created_at)
         VALUES (?, ?, 'feed', ?, 1200, 675, 1, 1, ?)`,
      )
      .run(newId(), id, `https://${a.source}.example/img/${id}.jpg`, t);
  }
  return id;
}
