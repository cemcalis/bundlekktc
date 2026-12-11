import { foldTr, slugifyTr } from "@ada/shared";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { loadConfig } from "../../src/config";
import { createDb } from "../../src/db";
import { initSchema } from "../../src/db/push";
import { seedDemoLarge } from "../../src/db/seed/index";
import { foldArticleColumns, newId, nowIso, sha256Hex } from "../../src/db/util";
import feedPlugin from "../../src/modules/feed";
import searchPlugin from "../../src/modules/search";

export const NOW = new Date("2026-11-26T09:00:00.000Z");

/** In-memory db seeded with the 150-story demo set plus a few hand-made diacritic stories. */
export async function makeSeededApp(): Promise<{ app: FastifyInstance; close: () => Promise<void> }> {
  const db = createDb(":memory:");
  await initSchema(db.sqlite);
  seedDemoLarge(db, { now: NOW });
  const src = db.sqlite.prepare("SELECT id FROM sources WHERE enabled = 1 LIMIT 1").get() as { id: string };
  addStory(
    db,
    src.id,
    "Kıbrıs’ta Nöbetçi Eczane Listesi Açıklandı",
    "Eczacılar Birliği güncel nöbet listesini yayımladı.",
    "yasam",
  );
  addStory(
    db,
    src.id,
    "GİRNE Limanı’nda Şiddetli Rüzgâr Uyarısı",
    "Çağlayan ve Şirinevler yönünde de rüzgâr bekleniyor, ığdır değil.",
    "gundem",
  );
  // Minimal app (feed + search only): independent of the other modules' plugins.
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("config", { ...loadConfig(), NODE_ENV: "test" });
  app.decorate("ada", db);
  await app.register(feedPlugin);
  await app.register(searchPlugin);
  await app.ready();
  return { app, close: () => app.close() };
}

export function addStory(
  db: ReturnType<typeof createDb>,
  sourceId: string,
  title: string,
  excerpt: string,
  category: string,
  state = "visible",
) {
  const ts = new Date(NOW.getTime() - 20 * 60_000).toISOString();
  const sid = newId(NOW.getTime());
  const aid = newId(NOW.getTime() + 1);
  const slug = slugifyTr(title);
  const url = `https://example.test/${slug}`;
  db.sqlite
    .prepare(
      `INSERT INTO stories (id, short_id, slug, category, region, lead_article_id, first_article_id, original_title, title_fold, body_fold,
        article_count, source_count, first_published_at, last_published_at, heat, state, districts, indexable, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,1,1,?,?,40,?,'[]',1,?,?)`,
    )
    .run(
      sid,
      sha256Hex(sid)
        .slice(0, 8)
        .replace(/[^0-9a-z]/g, "a"),
      slug,
      category,
      "kktc",
      aid,
      aid,
      title,
      foldTr(title),
      foldTr(`${title} ${excerpt}`),
      ts,
      ts,
      state,
      nowIso(NOW),
      nowIso(NOW),
    );
  const f = foldArticleColumns({ title, excerpt });
  db.sqlite
    .prepare(
      `INSERT INTO articles (id, short_id, source_id, url, url_hash, slug, category, region, lang, title, title_fold, excerpt, excerpt_fold, published_at, fetched_at,
        story_id, state, indexable, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
    )
    .run(
      aid,
      sha256Hex(aid)
        .slice(0, 8)
        .replace(/[^0-9a-z]/g, "b"),
      sourceId,
      url,
      sha256Hex(url),
      slug,
      category,
      "kktc",
      "tr",
      title,
      f.titleFold,
      excerpt,
      f.excerptFold,
      ts,
      ts,
      sid,
      state,
      nowIso(NOW),
      nowIso(NOW),
    );
  db.sqlite
    .prepare("INSERT INTO story_articles (story_id, article_id, role, added_at) VALUES (?,?,'first',?)")
    .run(sid, aid, ts);
  return { sid, aid };
}
