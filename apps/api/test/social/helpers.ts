import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { loadConfig } from "../../src/config";
import { seedDemo } from "../../src/db/seed";
import { createTestDb } from "../../src/db/testing";
import { silentLog } from "../../src/modules/images/deps";
import type { SocialDeps } from "../../src/modules/social/types";

export const NOW = Date.parse("2026-11-26T12:30:00.000Z");

export interface Env {
  deps: SocialDeps;
  /** short ids of stories whose lead source allows social images (+ a primary image row) */
  socialStories: string[];
  plainStories: string[];
  fetchCalls: { url: string; init?: RequestInit }[];
}

export async function makeEnv(
  opts: { fetch?: typeof fetch; config?: Record<string, unknown> } = {},
): Promise<Env> {
  const db = await createTestDb();
  seedDemo(db);
  const s = db.sqlite;
  // two demo sources become social-cleared (reuse + images.social + license.socialImages)
  s.exec(
    `UPDATE sources SET reuse='snippet+ai+social', config=json_set(config,'$.license.reuse','snippet+ai+social','$.license.socialImages',json('true'),'$.images.social',json('true'),'$.images.ogImage',json('true')) WHERE id IN ('demo-gazete','demo-ajans','demo-portal','demo-spor','demo-dunya')`,
  );
  const rows = s
    .prepare(
      "SELECT short_id, lead_article_id FROM stories WHERE state='visible' AND sensitive_class IS NULL AND election_political=0 ORDER BY heat DESC",
    )
    .all() as { short_id: string; lead_article_id: string }[];
  const socialStories: string[] = [];
  const plainStories: string[] = [];
  for (const r of rows) {
    const src = s
      .prepare("SELECT s.id FROM articles a JOIN sources s ON s.id=a.source_id WHERE a.id=?")
      .get(r.lead_article_id) as { id: string } | undefined;
    (src && src.id !== "demo-turkiye" ? socialStories : plainStories).push(r.short_id);
  }
  const fetchCalls: Env["fetchCalls"] = [];
  const photo = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#3070a0" } })
    .jpeg()
    .toBuffer();
  const deps: SocialDeps = {
    db,
    config: { ...loadConfig({}), NODE_ENV: "test", ...(opts.config as object) } as SocialDeps["config"],
    clock: { now: () => NOW },
    log: silentLog,
    cacheDir: mkdtempSync(join(tmpdir(), "ada-social-")),
    loadPhoto: async () => photo,
    fetch: opts.fetch
      ? (((url: string | URL | Request, init?: RequestInit) => {
          fetchCalls.push({ url: String(url), init });
          return (opts.fetch as typeof fetch)(url, init);
        }) as typeof fetch)
      : undefined,
  };
  return { deps, socialStories, plainStories, fetchCalls };
}

export const pngSize = (b: Buffer) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });
export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
