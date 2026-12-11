/**
 * Renders a sample of every card format from a seeded in-memory database.
 * Usage: pnpm --filter @ada/api exec tsx src/modules/social/cli/render-samples.ts [outDir]
 * Photos are original vector scenes (see scenes.ts) injected through deps.loadPhoto; policy is relaxed
 * on two demo sources so the photo path is exercised. Everything else is the production code path.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../../../config";
import { seedDemo } from "../../../db/seed";
import { createTestDb } from "../../../db/testing";
import { systemClock } from "../../../lib/time";
import { silentLog } from "../../images/deps";
import { rasterSvg } from "../art";
import { renderCardCached } from "../render";
import type { SocialDeps, SocialSubject } from "../types";
import { rng, SCENES } from "./scenes";

const out = resolve(process.argv[2] ?? ".tmp/social/samples");
mkdirSync(out, { recursive: true });
const db = await createTestDb();
seedDemo(db);
const sqlite = db.sqlite;
const clock = { now: () => Date.parse("2026-11-26T12:30:00.000Z") };

// relax policy on two demo sources and attach scene "photos" to the lead articles of some stories
sqlite.exec(
  `UPDATE sources SET reuse='snippet+ai+social', config=json_set(config,'$.license.reuse','snippet+ai+social','$.license.socialImages',json('true'),'$.images.social',json('true'),'$.images.ogImage',json('true')) WHERE id != 'demo-turkiye'`,
);
const stories = sqlite
  .prepare("SELECT short_id, lead_article_id, category FROM stories WHERE state='visible' ORDER BY heat DESC")
  .all() as { short_id: string; lead_article_id: string; category: string }[];
const sceneNames = Object.keys(SCENES);
const imgScene = new Map<string, string>();
stories.forEach((s, i) => {
  if (i % 3 === 2 || !s.lead_article_id) return; // some stories stay typographic
  const id = `img${String(i).padStart(10, "0")}`;
  sqlite
    .prepare(
      "INSERT INTO article_images (id, article_id, kind, original_url, width, height, allowed, is_primary, created_at) VALUES (?,?,?,?,?,?,1,1,?)",
    )
    .run(
      id,
      s.lead_article_id,
      "feed",
      `https://example.invalid/${id}.jpg`,
      1200,
      800,
      new Date().toISOString(),
    );
  imgScene.set(id, sceneNames[i % sceneNames.length] as string);
});
const upsert = sqlite.prepare(
  "INSERT OR REPLACE INTO service_snapshots (kind,key,data,source,fetched_at,valid_until,failures,stale) VALUES (?,?,?,?,?,?,0,0)",
);
const at = "2026-11-26T04:30:00.000Z";
const snap = (k: string, key: string, d: unknown) =>
  upsert.run(k, key, JSON.stringify(d), "sample", at, "2026-11-27T00:00:00.000Z");
for (const [id, t, c] of [
  ["lefkosa", 19.2, "clear"],
  ["girne", 17.4, "partly-cloudy"],
  ["gazimagusa", 18.1, "cloudy"],
  ["guzelyurt", 20.0, "clear"],
] as const)
  snap("weather", id, { district: id, current: { tempC: t, condition: c } });
snap("fx", "all", {
  rates: [
    { code: "USD", mid: 43.1, changePct: 0.12 },
    { code: "EUR", mid: 50.05, changePct: -0.08 },
    { code: "GBP", mid: 57.4, changePct: 0.21 },
  ],
});
snap("gold", "all", { items: [{ kind: "gram", buy: 5970, sell: 5985, changePct: 0.65 }] });
for (const [id, n, p] of [
  ["lefkosa", "Çınar Eczanesi", "0392 000 00 01"],
  ["girne", "Sahil Eczanesi", "0392 000 00 02"],
  ["gazimagusa", "Zeytin Eczanesi", "0392 000 00 03"],
] as const)
  snap("pharmacies", id, { items: [{ name: n, phone: p }] });

const deps: SocialDeps = {
  db,
  config: loadConfig({ NODE_ENV: "test", ADA_DB_PATH: ":memory:" }),
  clock: { now: () => clock.now() },
  log: silentLog,
  cacheDir: resolve(out, ".cache"),
  loadPhoto: async (id) => {
    const sc =
      imgScene.get(id) ?? sceneNames[[...id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % sceneNames.length];
    if (!sc) return null;
    const scene = SCENES[sc] as (r: () => number) => string;
    return rasterSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">${scene(rng(7))}</svg>`,
    );
  },
};
void systemClock;
void silentLog;

import { loadStory } from "../data";

const info = stories.map((s) => ({ s, l: loadStory(deps, s.short_id, "social") })).filter((x) => x.l);
const withImg = info.filter((x) => x.l?.photoImageId && !x.l.breaking).map((x) => x.s);
const noImg = info.filter((x) => !x.l?.photoImageId && !x.l?.breaking).map((x) => x.s);
const breaking = info.find((x) => x.l?.breaking)?.s ?? stories[0];
const a = withImg[0];
const b = withImg[1] ?? withImg[0];
const c = noImg[0] ?? stories[2];
console.log("withImg", withImg.length, "noImg", noImg.length);
if (!(a && b && c && breaking)) throw new Error("seed missing stories");
const jobs: [
  string,
  SocialSubject,
  "story" | "portrait" | "square" | "og",
  "light" | "dark",
  { style?: "breaking" | "category" }?,
][] = [];
for (const f of ["story", "portrait", "square", "og"] as const) {
  jobs.push([`std-${f}-dark`, { kind: "story", ref: a.short_id }, f, "dark"]);
  jobs.push([`std-${f}-light`, { kind: "story", ref: b.short_id }, f, "light"]);
  jobs.push([`noimg-${f}-dark`, { kind: "story", ref: c.short_id }, f, "dark"]);
  jobs.push([
    `breaking-${f}-dark`,
    { kind: "story", ref: breaking.short_id },
    f,
    "dark",
    { style: "breaking" },
  ]);
  jobs.push([`category-${f}-light`, { kind: "category", slug: "spor" }, f, "light"]);
  jobs.push([`rehber-${f}-dark`, { kind: "rehber", rehber: "gunluk" }, f, "dark"]);
}
jobs.push([
  "catcolored-portrait-light",
  { kind: "story", ref: c.short_id },
  "portrait",
  "light",
  { style: "category" },
]);
jobs.push(["rehber-doviz-og-light", { kind: "rehber", rehber: "doviz" }, "og", "light"]);
for (const v of ["dark", "light"] as const) {
  jobs.push([`digest-${v}-cover`, { kind: "digest", edition: "morning", slide: "cover" }, "portrait", v]);
  jobs.push([`digest-${v}-1`, { kind: "digest", edition: "morning", slide: 1 }, "portrait", v]);
  jobs.push([`digest-${v}-cta`, { kind: "digest", edition: "morning", slide: "cta" }, "portrait", v]);
}
let n = 0;
const t0 = Date.now();
for (const [name, subject, f, v, o] of jobs) {
  try {
    const r = await renderCardCached(deps, subject, f, v, o ?? {});
    writeFileSync(resolve(out, `${name}.png`), r.png);
    n++;
  } catch (e) {
    console.error("FAILED", name, (e as Error).message);
  }
}
console.log(`${n}/${jobs.length} cards -> ${out} in ${Date.now() - t0} ms`);
db.close();
