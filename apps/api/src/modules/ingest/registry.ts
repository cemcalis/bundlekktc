import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  type EffectiveSourcePolicy,
  effectiveSourcePolicy,
  type FeedConfig,
  type SourceConfig,
  SourceConfigSchema,
} from "@ada/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { AdaDb } from "../../db";
import { newId, nowIso } from "../../db/util";
import { feedsFor, sourceFeeds, sources } from "./db-tables";

export type SourceStatus = "active" | "paused" | "taken_down" | "blocked" | "error";

export interface LoadResult {
  sources: SourceConfig[];
  /** Per-entry problems (invalid shape etc.); one bad entry never blocks the rest. */
  errors: string[];
  files: string[];
}

/**
 * Reads data/sources/*.json. `user.json` (owner supplied) takes precedence over every catalog file:
 * an entry with the same id replaces the catalog entry wholesale.
 */
export function loadSourceFiles(dir: string): LoadResult {
  const errors: string[] = [];
  const byId = new Map<string, SourceConfig>();
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch (e) {
    return { sources: [], errors: [`cannot read ${dir}: ${(e as Error).message}`], files: [] };
  }
  names.sort((a, b) => (a === "user.json" ? 1 : b === "user.json" ? -1 : a.localeCompare(b)));
  for (const name of names) {
    const isUser = name === "user.json";
    let arr: unknown;
    try {
      arr = JSON.parse(readFileSync(join(dir, name), "utf8"));
    } catch (e) {
      errors.push(`${name}: invalid JSON (${(e as Error).message})`);
      continue;
    }
    if (!Array.isArray(arr)) {
      errors.push(`${name}: expected a JSON array`);
      continue;
    }
    arr.forEach((raw, i) => {
      const r = SourceConfigSchema.safeParse(raw);
      if (!r.success) {
        const id = (raw as { id?: string } | null)?.id ?? `#${i}`;
        errors.push(
          `${name}[${id}]: ${r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ")}`,
        );
        return;
      }
      byId.set(r.data.id, { ...r.data, origin: isUser ? "user" : "catalog" });
    });
  }
  return { sources: [...byId.values()], errors, files: names.map((n) => basename(n)) };
}

// ---------------------------------------------------------------------------------------------

export interface SourcePolicy extends EffectiveSourcePolicy {
  contentMode: SourceConfig["content"]["mode"];
  reuse: SourceConfig["license"]["reuse"];
  aiProcessing: SourceConfig["license"]["aiProcessing"];
  robotsAllowsFeeds: boolean;
  robotsCheckedAt: string | null;
  tdmReservation: boolean;
  contentSignal: SourceConfig["license"]["contentSignal"];
  noSnippet: boolean;
  maxSnippet: number | null;
  crawlDelaySec: number | null;
  botChallenged: boolean;
}

export function sourcePolicy(c: SourceConfig): SourcePolicy {
  const base = effectiveSourcePolicy(c);
  const l = c.license;
  return {
    ...base,
    contentMode: c.content.mode,
    reuse: l.reuse,
    aiProcessing: l.aiProcessing,
    robotsAllowsFeeds: l.robotsAllowsFeeds,
    robotsCheckedAt: l.robotsCheckedAt,
    tdmReservation: l.tdmReservation,
    contentSignal: l.contentSignal,
    noSnippet: l.noSnippet,
    maxSnippet: l.maxSnippet,
    crawlDelaySec: l.crawlDelaySec,
    botChallenged: l.botChallenged,
  };
}

export interface FeedRecord {
  id: string;
  sourceId: string;
  url: string;
  config: FeedConfig;
  enabled: boolean;
  etag: string | null;
  lastModified: string | null;
  contentHash: string | null;
  nextFetchAt: string | null;
  lastFetchedAt: string | null;
  lastSuccessAt: string | null;
  failCount: number;
  lastItemCount: number | null;
}

export interface SourceRecord {
  id: string;
  /** Config with the DB-held admin overrides (enabled, weight, status gates) applied. */
  config: SourceConfig;
  enabled: boolean;
  weight: number;
  status: SourceStatus;
  pausedReason: string | null;
  origin: "catalog" | "user" | "admin";
  consecutiveFailures: number;
  lastSuccessAt: string | null;
  lastItemAt: string | null;
  lastError: string | null;
  policy: SourcePolicy;
  feeds: FeedRecord[];
}

type SourceRow = typeof sources.$inferSelect;
type FeedRow = typeof sourceFeeds.$inferSelect;

function toFeedRecord(r: FeedRow): FeedRecord {
  return {
    id: r.id,
    sourceId: r.sourceId,
    url: r.url,
    config: { ...r.config, enabled: !!r.enabled && r.config.enabled !== false },
    enabled: !!r.enabled,
    etag: r.etag,
    lastModified: r.lastModified,
    contentHash: r.contentHash,
    nextFetchAt: r.nextFetchAt,
    lastFetchedAt: r.lastFetchedAt,
    lastSuccessAt: r.lastSuccessAt,
    failCount: r.failCount,
    lastItemCount: r.lastItemCount,
  };
}

function toSourceRecord(r: SourceRow, feeds: FeedRow[]): SourceRecord {
  const config: SourceConfig = { ...r.config, enabled: !!r.enabled, weight: r.weight };
  return {
    id: r.id,
    config,
    enabled: !!r.enabled,
    weight: r.weight,
    status: r.status as SourceStatus,
    pausedReason: r.pausedReason,
    origin: r.origin as SourceRecord["origin"],
    consecutiveFailures: r.consecutiveFailures,
    lastSuccessAt: r.lastSuccessAt,
    lastItemAt: r.lastItemAt,
    lastError: r.lastError,
    policy: sourcePolicy(config),
    feeds: feeds.map(toFeedRecord),
  };
}

export function getSources(db: AdaDb, opts: { enabledOnly?: boolean } = {}): SourceRecord[] {
  const rows = opts.enabledOnly
    ? db.db.select().from(sources).where(eq(sources.enabled, true)).all()
    : db.db.select().from(sources).all();
  if (rows.length === 0) return [];
  const feeds = db.db
    .select()
    .from(sourceFeeds)
    .where(
      inArray(
        sourceFeeds.sourceId,
        rows.map((r) => r.id),
      ),
    )
    .all();
  const bySource = new Map<string, FeedRow[]>();
  for (const f of feeds) bySource.set(f.sourceId, [...(bySource.get(f.sourceId) ?? []), f]);
  return rows.map((r) => toSourceRecord(r, bySource.get(r.id) ?? []));
}

export function getSource(db: AdaDb, id: string): SourceRecord | null {
  const row = db.db.select().from(sources).where(eq(sources.id, id)).get();
  if (!row) return null;
  return toSourceRecord(row, feedsFor(db, id));
}

function hotColumns(c: SourceConfig) {
  return {
    reuse: c.license.reuse,
    aiProcessing: c.license.aiProcessing,
    contentMode: c.content.mode,
    imageProxy: c.images.proxy,
    imageOgImage: c.images.ogImage,
    imageSocial: c.images.social,
    socialImages: c.license.socialImages,
    robotsCheckedAt: c.license.robotsCheckedAt,
    tosReviewedAt: c.license.tosReviewedAt,
  };
}

/** True when an editor changed hot policy columns without going through setSourceOverrides. */
function hotDiverges(row: SourceRow): boolean {
  const c = row.config;
  const expectedEnabled = c.enabled && c.license.reuse !== "forbidden";
  return (
    row.reuse !== c.license.reuse ||
    row.aiProcessing !== c.license.aiProcessing ||
    row.contentMode !== c.content.mode ||
    !!row.enabled !== expectedEnabled ||
    row.weight !== c.weight ||
    !!row.imageProxy !== c.images.proxy ||
    !!row.imageOgImage !== c.images.ogImage ||
    !!row.imageSocial !== c.images.social ||
    !!row.socialImages !== c.license.socialImages
  );
}

/** The stored config with the hot columns (the truth read by gates) folded back in. */
function withHotOverrides(row: SourceRow): SourceConfig {
  const c = row.config;
  if (!hotDiverges(row)) return c;
  return {
    ...c,
    enabled: !!row.enabled,
    weight: row.weight,
    license: {
      ...c.license,
      reuse: row.reuse as SourceConfig["license"]["reuse"],
      aiProcessing: row.aiProcessing as SourceConfig["license"]["aiProcessing"],
      socialImages: !!row.socialImages,
    },
    content: { ...c.content, mode: row.contentMode as SourceConfig["content"]["mode"] },
    images: {
      ...c.images,
      proxy: !!row.imageProxy,
      ogImage: !!row.imageOgImage,
      social: !!row.imageSocial,
    },
    origin: "admin",
  };
}

export interface SyncResult {
  created: number;
  updated: number;
  feedsUpserted: number;
  feedsDisabled: number;
}

/**
 * Loads the registry into the sources/source_feeds tables. Runs on boot (and after owner intake).
 * Rows an admin has edited (origin = "admin") keep enabled/weight/license/content/images; runtime
 * state (status, health, ETags) is never reset by a sync; taken-down/paused sources stay so.
 */
/** A publisher reservation (catalog or earlier robots check) always beats a stored admin override. */
function guardReservations(
  prev: SourceConfig["license"],
  cat: SourceConfig["license"],
): SourceConfig["license"] {
  const no = (a: boolean | null, b: boolean | null) => (a === false || b === false ? false : (a ?? b));
  const contentSignal = {
    aiTrain: no(prev.contentSignal.aiTrain, cat.contentSignal.aiTrain),
    search: no(prev.contentSignal.search, cat.contentSignal.search),
    aiInput: no(prev.contentSignal.aiInput, cat.contentSignal.aiInput),
  };
  const tdmReservation = prev.tdmReservation || cat.tdmReservation;
  const reserved = tdmReservation || contentSignal.aiTrain === false || contentSignal.aiInput === false;
  return { ...prev, tdmReservation, contentSignal, ...(reserved ? { aiProcessing: "none" as const } : {}) };
}

export function syncRegistry(db: AdaDb, list: SourceConfig[], now = Date.now()): SyncResult {
  const res: SyncResult = { created: 0, updated: 0, feedsUpserted: 0, feedsDisabled: 0 };
  const ts = nowIso(now);
  db.sqlite.transaction(() => {
    for (const cfg of list) {
      const existing = db.db.select().from(sources).where(eq(sources.id, cfg.id)).get();
      if (!existing) {
        db.db
          .insert(sources)
          .values({
            id: cfg.id,
            name: cfg.name,
            shortName: cfg.shortName,
            region: cfg.region,
            country: cfg.country,
            lang: cfg.lang,
            kind: cfg.kind,
            homepage: cfg.homepage,
            logoUrl: cfg.logoUrl,
            enabled: cfg.enabled && cfg.license.reuse !== "forbidden",
            weight: cfg.weight,
            defaultCategory: cfg.defaultCategory,
            ...hotColumns(cfg),
            status: cfg.license.botChallenged ? "blocked" : "active",
            pausedReason: cfg.license.botChallenged ? "bot challenge noted in catalog" : null,
            origin: cfg.origin,
            config: cfg,
            createdAt: ts,
            updatedAt: ts,
          })
          .run();
        res.created++;
      } else {
        // Overridden = flagged origin "admin" OR the hot columns diverge from the stored config JSON
        // (some writer flipped them directly, e.g. a bulk "AI'yi ac" or a SQL fix): never rewrite those.
        const prev = withHotOverrides(existing);
        const adminOwned = existing.origin === "admin" || hotDiverges(existing);
        const merged: SourceConfig = adminOwned
          ? {
              ...cfg,
              enabled: !!existing.enabled,
              weight: existing.weight,
              license: guardReservations(prev.license, cfg.license),
              content: prev.content,
              images: prev.images,
              origin: "admin",
            }
          : cfg;
        const enabled = adminOwned ? !!existing.enabled : cfg.enabled && cfg.license.reuse !== "forbidden";
        const weight = adminOwned ? existing.weight : cfg.weight;
        db.db
          .update(sources)
          .set({
            name: cfg.name,
            shortName: cfg.shortName,
            region: cfg.region,
            country: cfg.country,
            lang: cfg.lang,
            kind: cfg.kind,
            homepage: cfg.homepage,
            logoUrl: cfg.logoUrl,
            enabled,
            weight,
            defaultCategory: cfg.defaultCategory,
            ...hotColumns(merged),
            origin: adminOwned ? "admin" : cfg.origin,
            config: { ...merged, enabled, weight },
            updatedAt: ts,
          })
          .where(eq(sources.id, cfg.id))
          .run();
        res.updated++;
      }
      const have = new Map(feedsFor(db, cfg.id).map((f) => [f.url, f]));
      const seen = new Set<string>();
      for (const f of cfg.feeds) {
        seen.add(f.url);
        const row = have.get(f.url);
        if (row) {
          db.db
            .update(sourceFeeds)
            .set({
              type: f.type,
              category: f.category,
              label: f.label,
              intervalMin: f.intervalMin,
              enabled: f.enabled,
              config: f,
              updatedAt: ts,
            })
            .where(eq(sourceFeeds.id, row.id))
            .run();
        } else {
          db.db
            .insert(sourceFeeds)
            .values({
              id: newId(now),
              sourceId: cfg.id,
              url: f.url,
              type: f.type,
              category: f.category,
              label: f.label,
              intervalMin: f.intervalMin,
              enabled: f.enabled,
              config: f,
              createdAt: ts,
              updatedAt: ts,
            })
            .run();
        }
        res.feedsUpserted++;
      }
      for (const [url, row] of have) {
        if (!seen.has(url) && row.enabled) {
          db.db
            .update(sourceFeeds)
            .set({ enabled: false, updatedAt: ts })
            .where(eq(sourceFeeds.id, row.id))
            .run();
          res.feedsDisabled++;
        }
      }
    }
  })();
  return res;
}

export interface SourceOverrides {
  enabled?: boolean;
  weight?: number;
  license?: Partial<SourceConfig["license"]>;
  content?: Partial<SourceConfig["content"]>;
  images?: Partial<SourceConfig["images"]>;
}

/** Admin edit: validated through SourceConfigSchema (legal invariants hold), persisted, survives syncs. */
export function setSourceOverrides(
  db: AdaDb,
  id: string,
  patch: SourceOverrides,
  now = Date.now(),
): SourceRecord {
  const row = db.db.select().from(sources).where(eq(sources.id, id)).get();
  if (!row) throw new Error(`unknown source ${id}`);
  const cur = row.config;
  const next = SourceConfigSchema.parse({
    ...cur,
    enabled: patch.enabled ?? !!row.enabled,
    weight: patch.weight ?? row.weight,
    license: { ...cur.license, ...patch.license },
    content: { ...cur.content, ...patch.content },
    images: { ...cur.images, ...patch.images },
    origin: "admin",
  });
  db.db
    .update(sources)
    .set({
      enabled: next.enabled,
      weight: next.weight,
      ...hotColumns(next),
      origin: "admin",
      config: next,
      updatedAt: nowIso(now),
    })
    .where(eq(sources.id, id))
    .run();
  return getSource(db, id) as SourceRecord;
}

/** Pause / take down / unblock. Taken-down sources are never fetched until an admin sets them active. */
export function setSourceStatus(
  db: AdaDb,
  id: string,
  status: SourceStatus,
  reason: string | null = null,
  now = Date.now(),
): void {
  db.db
    .update(sources)
    .set({ status, pausedReason: reason, updatedAt: nowIso(now) })
    .where(and(eq(sources.id, id)))
    .run();
}
