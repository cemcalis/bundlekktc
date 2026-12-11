import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type FeedConfig, type SourceConfig, SourceConfigSchema, slugifyTr } from "@ada/shared";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const API_ROOT = join(HERE, "..", "..");
export const FEEDS_DIR = join(API_ROOT, "test", "fixtures", "feeds");
export const SOURCES_DIR = join(API_ROOT, "data", "sources");

/** Fixed test clock: the fixtures were captured on 2026-11-25. */
export const NOW = Date.parse("2026-11-26T10:00:00Z");

export function loadCatalog(): SourceConfig[] {
  const out: SourceConfig[] = [];
  for (const f of readdirSync(SOURCES_DIR).filter((n) => n.endsWith(".json") && n !== "user.json")) {
    const arr = JSON.parse(readFileSync(join(SOURCES_DIR, f), "utf8")) as unknown[];
    for (const raw of arr) out.push(SourceConfigSchema.parse(raw));
  }
  return out;
}

export interface FixtureCase {
  file: string;
  name: string;
  source: SourceConfig;
  feed: FeedConfig;
  body: string;
}

/** `<sourceId>--<label>.<ext>` resolved against the catalog (id/label prefix tolerant). */
export function loadFixtureCases(): FixtureCase[] {
  const catalog = loadCatalog();
  const cases: FixtureCase[] = [];
  for (const file of readdirSync(FEEDS_DIR).sort()) {
    const m = /^(.+?)--(.+)\.(xml|json|html)$/.exec(file);
    if (!m) continue;
    const [, sid, label] = m as unknown as [string, string, string];
    const source =
      catalog.find((s) => s.id === sid) ??
      catalog.find((s) => s.id === `${sid}-en`) ??
      catalog.find((s) => s.id.startsWith(sid));
    if (!source) throw new Error(`no source for fixture ${file}`);
    const slug = (f: FeedConfig) => slugifyTr(f.label);
    const feed =
      source.feeds.find((f) => slug(f) === label) ??
      source.feeds.find((f) => slug(f).startsWith(label)) ??
      source.feeds.find((f) => label.startsWith(slug(f).slice(0, 6))) ??
      (source.feeds.length === 1 ? source.feeds[0] : undefined) ??
      source.feeds[0];
    if (!feed) throw new Error(`no feed for fixture ${file}`);
    cases.push({
      file,
      name: `${source.id}/${feed.label}`,
      source,
      feed,
      body: readFileSync(join(FEEDS_DIR, file), "utf8"),
    });
  }
  return cases;
}
