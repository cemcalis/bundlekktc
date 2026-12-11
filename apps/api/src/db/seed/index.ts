import { join } from "node:path";
import { foldTr, slugifyTr, TOPIC_SEEDS } from "@ada/shared";
import { loadSourceFiles, syncRegistry } from "../../modules/ingest/registry";
import { refreshRanks } from "../../modules/rank/job";
import { authorKeyOf, demoAuthor } from "../extras";
import type { AdaDb } from "../index";
import {
  aiOutputs,
  articleImages,
  articles,
  articleTopics,
  stories,
  storyArticles,
  storyTopics,
  topics,
} from "../schema";
import { foldArticleColumns, newId, nowIso, sha256Hex } from "../util";
import { GUNLER, KURUMLAR, PLACES, TEMPLATES, type Tpl } from "./data";

export interface LargeSeedOptions {
  /** Reference "now"; defaults to the real clock so the demo always looks fresh. */
  now?: Date;
  /** Number of stories (default 150). */
  count?: number;
  /** Directory with the catalog source JSON files (default apps/api/data/sources). */
  sourcesDir?: string;
  seed?: number;
}

export interface LargeSeedResult {
  sources: number;
  stories: number;
  articles: number;
  withImage: number;
}

function mulberry32(a: number): () => number {
  let s = a >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function short8(seed: string): string {
  return BigInt(`0x${sha256Hex(seed).slice(0, 14)}`)
    .toString(36)
    .padStart(8, "0")
    .slice(0, 8);
}

const VARIANTS = [
  (t: string) => t,
  (t: string) => `${t.replace(/[.!]$/, "")}: ayrıntılar belli oldu`,
  (t: string) => `Son dakika: ${t}`,
  (t: string) => `${t.replace(/[.!]$/, "")}, yetkililer açıklama yaptı`,
  (t: string) => `${t.replace(/[.!]$/, "")} (video)`,
];

/**
 * Fills a fresh database with ~150 realistic, fictional KKTC-flavoured stories over the catalog sources.
 * Deterministic for a given (now, seed). Refuses nothing: callers check for an empty db (see cli.ts).
 */
export function seedDemoLarge(handle: AdaDb, opts: LargeSeedOptions = {}): LargeSeedResult {
  const now = opts.now ?? new Date();
  const count = opts.count ?? 150;
  const rnd = mulberry32(opts.seed ?? 20261126);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)] as T;
  const nowS = nowIso(now);
  const { db } = handle;

  const dir = opts.sourcesDir ?? join(process.cwd(), "data", "sources");
  const loaded = loadSourceFiles(dir);
  if (loaded.sources.length > 0) syncRegistry(handle, loaded.sources, now.getTime());
  const srcRows = handle.sqlite
    .prepare("SELECT id, kind, region, weight FROM sources WHERE enabled = 1")
    .all() as { id: string; kind: string; region: string; weight: number }[];
  if (srcRows.length === 0) throw new Error(`seed: no sources available (looked in ${dir})`);
  const newsKinds = new Set(["newspaper", "portal", "agency"]);
  const local = srcRows.filter((s) => s.region === "kktc" && newsKinds.has(s.kind));
  const worldPool = srcRows.filter((s) => s.region === "world");
  const poolFor = (region: string) => {
    const p = region === "world" && worldPool.length > 0 ? worldPool : local;
    return p.length > 0 ? p : srcRows;
  };

  // weighted template plan: kktc ~2/3, tr ~1/6, world ~1/6
  const byRegion = (r: string) => TEMPLATES.filter((t) => t.region === r);
  const plan: Tpl[] = [];
  for (let i = 0; i < count; i++) {
    const r = i % 6 === 4 ? "tr" : i % 6 === 5 ? "world" : "kktc";
    const list = byRegion(r);
    plan.push(list[Math.floor(i / 6) % list.length] as Tpl);
  }

  const topicIds = new Map<string, string>();
  const seenTitles = new Set<string>();
  let articleCount = 0;
  let withImage = 0;

  db.transaction((tx) => {
    for (const t of TOPIC_SEEDS) {
      const id = newId(now.getTime());
      topicIds.set(t.slug, id);
      tx.insert(topics)
        .values({
          id,
          slug: t.slug,
          kind: t.kind,
          nameTr: t.tr,
          nameEn: t.en,
          districtId: t.districtId ?? null,
          aliases: (t.aliases ?? []).map(foldTr),
          seeded: true,
          createdAt: nowS,
        })
        .onConflictDoNothing()
        .run();
    }
    for (const r of tx.select().from(topics).all()) topicIds.set(r.slug, r.id);

    plan.forEach((tpl, si) => {
      const place = pick(PLACES);
      let title = "";
      for (let attempt = 0; attempt < 12; attempt++) {
        const sayi = String(2 + Math.floor(rnd() * 58));
        title = pick(tpl.titles)
          .replaceAll("{yer}", place.tr)
          .replaceAll("{sayi}", sayi)
          .replaceAll("{gun}", pick(GUNLER))
          .replaceAll("{kurum}", pick(KURUMLAR));
        if (!seenTitles.has(title)) break;
        title = `${title} (${pick(GUNLER)})`;
      }
      seenTitles.add(title);
      const excerpt = pick(tpl.excerpts);

      // age: skewed to recent (about 60% within 24 h, tail to 10 days)
      const u = rnd();
      const minutesAgo = Math.max(4, Math.round(u < 0.6 ? u * 1440 : 1440 + (u - 0.6) * 2.5 * 12000));
      const nArticles = rnd() < 0.3 ? 1 : 2 + Math.floor(rnd() * 4);
      const srcPool = poolFor(tpl.region);
      const chosen: typeof srcPool = [];
      while (chosen.length < Math.min(nArticles, srcPool.length)) {
        const s = pick(srcPool);
        if (!chosen.includes(s)) chosen.push(s);
      }
      const first = new Date(now.getTime() - minutesAgo * 60_000);
      const gaps = chosen.map((_, i) => i * (6 + Math.floor(rnd() * 14)) * 60_000);
      const last = new Date(first.getTime() + (gaps.at(-1) ?? 0));
      const storyId = newId(first.getTime() + si);
      const key = `${si}:${title}`;
      const sensitive = tpl.sensitive ?? null;
      const hasImage = !sensitive && rnd() < 0.6;
      const slug = slugifyTr(title);
      const useNeutral = !sensitive && rnd() < 0.35;
      const neutral = useNeutral ? title.replace(/[!]/g, "").replace(/^Son dakika: /, "") : null;
      const placeTopic = tpl.place ? place.id : null;
      const topicSlugs = [...new Set([...(placeTopic ? [placeTopic] : []), ...tpl.topics])].filter((s) =>
        topicIds.has(s),
      );
      const articleIds = chosen.map((_, i) => newId(first.getTime() + (gaps[i] ?? 0)));

      tx.insert(stories)
        .values({
          id: storyId,
          shortId: short8(`story:${key}`),
          slug,
          category: tpl.category,
          region: tpl.region,
          leadArticleId: articleIds[0],
          firstArticleId: articleIds[0],
          originalTitle: title,
          neutralTitle: neutral,
          titleFold: foldTr(neutral ?? title),
          bodyFold: foldTr(`${neutral ?? title} ${excerpt} ${chosen.map((c) => c.id).join(" ")}`),
          articleCount: chosen.length,
          sourceCount: chosen.length,
          firstPublishedAt: first.toISOString(),
          lastPublishedAt: last.toISOString(),
          sensitiveClass: sensitive,
          electionPolitical: tpl.election ?? false,
          aiBlocked: Boolean(sensitive),
          districts: tpl.place ? [place.id] : [],
          state: "visible",
          indexable: !sensitive,
          createdAt: nowS,
          updatedAt: nowS,
        })
        .run();

      chosen.forEach((src, ai) => {
        const id = articleIds[ai] as string;
        const aTitle = (VARIANTS[ai % VARIANTS.length] as (t: string) => string)(title);
        const aSlug = slugifyTr(aTitle);
        const url = `https://${src.id}.example/haber/${aSlug}-${short8(`u:${key}:${src.id}`)}`;
        const published = new Date(first.getTime() + (gaps[ai] ?? 0));
        tx.insert(articles)
          .values({
            id,
            shortId: short8(`article:${key}:${src.id}`),
            sourceId: src.id,
            url,
            urlHash: sha256Hex(url),
            slug: aSlug,
            author: demoAuthor(src.id, ai),
            authorKey: authorKeyOf(demoAuthor(src.id, ai)),
            category: tpl.category,
            region: tpl.region,
            title: aTitle,
            ...foldArticleColumns({ title: aTitle, excerpt }),
            excerpt,
            publishedAt: published.toISOString(),
            fetchedAt: published.toISOString(),
            storyId,
            state: "visible",
            sensitiveClass: sensitive,
            indexable: ai === 0 && !sensitive,
            electionPolitical: tpl.election ?? false,
            viewCount: Math.floor(rnd() * 400),
            createdAt: nowS,
            updatedAt: nowS,
          })
          .run();
        if (ai === 0 && hasImage) {
          const hueA = Math.floor(rnd() * 360);
          tx.insert(articleImages)
            .values({
              id: newId(first.getTime() + 1000 + si),
              articleId: id,
              kind: "feed",
              originalUrl: `gradient:${hueA}:${(hueA + 40 + Math.floor(rnd() * 80)) % 360}`,
              width: 1280,
              height: 720,
              credit: null,
              alt: title,
              allowed: true,
              isPrimary: true,
              createdAt: nowS,
            })
            .run();
          withImage++;
        }
        for (const slugT of topicSlugs) {
          tx.insert(articleTopics)
            .values({ articleId: id, topicId: topicIds.get(slugT) as string, score: 1 })
            .run();
        }
        tx.insert(storyArticles)
          .values({
            storyId,
            articleId: id,
            role: ai === 0 ? "first" : "member",
            addedAt: published.toISOString(),
          })
          .run();
        articleCount++;
      });

      for (const slugT of topicSlugs) {
        tx.insert(storyTopics)
          .values({ storyId, topicId: topicIds.get(slugT) as string, score: 1, origin: "rule" })
          .run();
      }
      if (!sensitive && rnd() < 0.4) {
        tx.insert(aiOutputs)
          .values({
            id: newId(first.getTime() + 5000 + si),
            kind: "summary",
            subjectKind: "story",
            subjectId: storyId,
            inputHash: sha256Hex(key),
            model: "demo-extractive",
            promptVersion: "demo-1",
            status: "ok",
            outputText: excerpt,
            inputArticleIds: articleIds,
            groundingScore: 1,
            gates: [],
            createdAt: nowS,
            updatedAt: nowS,
          })
          .run();
      }
    });
  });

  refreshRanks(handle, { now: now.getTime(), electionMode: false });
  return { sources: srcRows.length, stories: count, articles: articleCount, withImage };
}
