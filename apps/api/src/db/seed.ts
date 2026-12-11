import { foldTr, slugifyTr, TOPIC_SEEDS } from "@ada/shared";
import { authorKeyOf, demoAuthor } from "./extras";
import type { AdaDb } from "./index";
import {
  aiOutputs,
  articleImages,
  articles,
  articleTopics,
  digests,
  sources,
  stories,
  storyArticles,
  storyTopics,
  topics,
} from "./schema";
import { foldArticleColumns, newId, nowIso, sha256Hex } from "./util";

/** Deterministic 8-char [0-9a-z] id from a seed string (stable fixtures across runs). */
export function det8(seed: string): string {
  return BigInt(`0x${sha256Hex(seed).slice(0, 14)}`)
    .toString(36)
    .padStart(8, "0")
    .slice(0, 8);
}

/** Fictional demo publishers (names make clear they are not real outlets). */
const DEMO_SOURCES = [
  { id: "demo-gazete", name: "Örnek Gazete", kind: "newspaper", region: "kktc", weight: 0.85 },
  { id: "demo-portal", name: "Örnek Portal", kind: "portal", region: "kktc", weight: 0.6 },
  { id: "demo-ajans", name: "Örnek Ajans", kind: "agency", region: "kktc", weight: 0.9 },
  { id: "demo-spor", name: "Örnek Spor", kind: "portal", region: "kktc", weight: 0.5 },
  { id: "demo-turkiye", name: "Örnek Türkiye", kind: "newspaper", region: "tr", weight: 0.7 },
  { id: "demo-dunya", name: "Demo World", kind: "newspaper", region: "world", weight: 0.75 },
] as const;

interface DemoStory {
  key: string;
  region: "kktc" | "tr" | "world";
  category: string;
  title: string;
  neutral?: string;
  excerpt: string;
  sources: string[];
  minutesAgo: number;
  heat: number;
  topics: string[];
  districts?: string[];
  breaking?: boolean;
  featured?: boolean;
  sensitive?: string;
  election?: boolean;
  summary?: string;
}

export const DEMO_STORIES: DemoStory[] = [
  {
    key: "girne-sahil",
    region: "kktc",
    category: "gundem",
    title: "Girne sahil yolunda çalışma sona eriyor!",
    neutral: "Girne’de sahil yolu çalışması bu hafta tamamlanıyor",
    excerpt:
      "Girne Belediyesi, sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.",
    sources: ["demo-gazete", "demo-portal", "demo-ajans"],
    minutesAgo: 45,
    heat: 82,
    topics: ["girne", "trafik", "belediye"],
    districts: ["girne"],
    featured: true,
    summary: "Girne Belediyesi’ne göre sahil yolundaki asfalt çalışması cuma gününe kadar tamamlanacak.",
  },
  {
    key: "elektrik-kesinti",
    region: "kktc",
    category: "yasam",
    title: "Lefkoşa’nın bazı mahallelerinde planlı elektrik kesintisi",
    excerpt: "Kesintinin sabah saatlerinde birkaç saat süreceği bildirildi.",
    sources: ["demo-portal", "demo-ajans"],
    minutesAgo: 20,
    heat: 90,
    topics: ["lefkosa", "elektrik"],
    districts: ["lefkosa"],
    breaking: true,
    summary:
      "Kurumun duyurusuna göre Lefkoşa’nın bazı mahallelerinde sabah saatlerinde planlı kesinti yapılacak.",
  },
  {
    key: "magusa-liman",
    region: "kktc",
    category: "ekonomi",
    title: "Gazimağusa Limanı’na kruvaziyer gemisi yanaştı",
    excerpt: "Sezonun ilk kruvaziyer gemisi limana yanaştı, turistler şehir turuna çıktı.",
    sources: ["demo-gazete", "demo-portal"],
    minutesAgo: 180,
    heat: 55,
    topics: ["gazimagusa", "turizm", "ulasim"],
    districts: ["gazimagusa"],
    featured: true,
    summary: "Haberlere göre sezonun ilk kruvaziyer gemisi Gazimağusa Limanı’na yanaştı.",
  },
  {
    key: "futbol-derbi",
    region: "kktc",
    category: "spor",
    title: "Ligde hafta sonu derbisi heyecanı",
    excerpt: "Federasyon, hafta sonu oynanacak derbinin saatini ve hakemlerini açıkladı.",
    sources: ["demo-spor", "demo-gazete", "demo-portal"],
    minutesAgo: 300,
    heat: 64,
    topics: ["futbol"],
    summary: "Federasyonun açıklamasına göre derbi hafta sonu oynanacak.",
  },
  {
    key: "universite-burs",
    region: "kktc",
    category: "yasam",
    title: "Üniversite burs başvuruları başladı",
    excerpt: "Başvurular önümüzdeki ay sonuna kadar çevrim içi alınacak.",
    sources: ["demo-ajans"],
    minutesAgo: 600,
    heat: 30,
    topics: ["universite", "egitim"],
  },
  {
    key: "grip-asisi",
    region: "kktc",
    category: "yasam",
    title: "Sağlık Bakanlığı grip aşısı takvimini açıkladı",
    excerpt: "Aşılama merkezleri ve çalışma saatleri bakanlık duyurusunda yer aldı.",
    sources: ["demo-ajans", "demo-gazete"],
    minutesAgo: 420,
    heat: 48,
    topics: ["saglik"],
    sensitive: "health",
  },
  {
    key: "tr-faiz",
    region: "tr",
    category: "ekonomi",
    title: "Merkez Bankası faiz kararını açıkladı",
    excerpt: "Karar metninde enflasyon görünümüne ilişkin değerlendirmeler yer aldı.",
    sources: ["demo-turkiye", "demo-dunya"],
    minutesAgo: 90,
    heat: 75,
    topics: ["doviz", "borsa"],
    summary: "Karar metnine göre politika faizi açıklandı.",
  },
  {
    key: "tr-super-lig",
    region: "tr",
    category: "spor",
    title: "Süper Lig’de haftanın maçları belli oldu",
    excerpt: "Haftanın programı ve yayın saatleri duyuruldu.",
    sources: ["demo-turkiye"],
    minutesAgo: 240,
    heat: 40,
    topics: ["futbol"],
  },
  {
    key: "dunya-iklim",
    region: "world",
    category: "dunya",
    title: "İklim zirvesinde son gün müzakereleri sürüyor",
    excerpt: "Delegasyonlar ortak bildiri metni üzerinde görüşmeye devam ediyor.",
    sources: ["demo-dunya", "demo-turkiye"],
    minutesAgo: 150,
    heat: 58,
    topics: ["cevre"],
    summary: "Haberlere göre delegasyonlar ortak bildiri metni üzerinde çalışıyor.",
  },
  {
    key: "dunya-yz",
    region: "world",
    category: "teknoloji",
    title: "Yapay zekâ düzenlemesi için yeni taslak yayımlandı",
    excerpt: "Taslak, yüksek riskli sistemler için ek yükümlülükler öngörüyor.",
    sources: ["demo-dunya"],
    minutesAgo: 360,
    heat: 35,
    topics: ["yapay-zeka"],
  },
  {
    key: "guzelyurt-narenciye",
    region: "kktc",
    category: "yasam",
    title: "Güzelyurt’ta narenciye hasadı başladı",
    excerpt: "Üreticiler bu yıl verimin geçen yıla göre farklı olduğunu söyledi.",
    sources: ["demo-portal"],
    minutesAgo: 720,
    heat: 28,
    topics: ["guzelyurt", "tarim"],
    districts: ["guzelyurt"],
  },
  {
    key: "secim-miting",
    region: "kktc",
    category: "siyaset",
    title: "Seçim öncesi parti miting programları açıklandı",
    excerpt: "Partiler seçim dönemi miting takvimlerini duyurdu.",
    sources: ["demo-gazete", "demo-ajans"],
    minutesAgo: 130,
    heat: 70,
    topics: ["secim"],
    sensitive: "election",
    election: true,
  },
];

export interface SeedOptions {
  /** Reference "now" (default fixed for deterministic fixtures). */
  now?: Date;
}

export interface SeedResult {
  sources: number;
  stories: number;
  articles: number;
}

/**
 * Inserts fictional demo data: 6 demo sources, the topic seeds, 12 stories (3 regions, 7 categories,
 * 1-3 articles each), AI summaries for some stories and one digest. Idempotent only on an empty db.
 * Contract tests for feed/search/story modules rely on this exact content.
 */
export function seedDemo(handle: AdaDb, opts: SeedOptions = {}): SeedResult {
  const now = opts.now ?? new Date("2026-11-26T09:00:00.000Z");
  const nowS = nowIso(now);
  const { db } = handle;
  let articleCount = 0;

  db.transaction((tx) => {
    for (const s of DEMO_SOURCES) {
      const config = {
        id: s.id,
        name: s.name,
        shortName: s.name,
        region: s.region,
        country: "KKTC",
        lang: "tr",
        kind: s.kind,
        homepage: `https://${s.id}.example/`,
        enabled: true,
        weight: s.weight,
        defaultCategory: "gundem",
        feeds: [],
        images: { inFeed: true, strategy: "enclosure", proxy: true, ogImage: false, social: false },
        license: {
          reuse: "snippet+ai+link",
          aiProcessing: "excerpt",
          socialImages: false,
          robotsAllowsFeeds: true,
          robotsCheckedAt: "2026-11-25",
          tosReviewed: true,
          tosReviewedAt: "2026-11-25",
          contentSignal: { aiTrain: null, search: null, aiInput: null },
          tdmReservation: false,
          noSnippet: false,
          maxSnippet: null,
          crawlDelaySec: null,
          botChallenged: false,
          fullTextLicenseRef: null,
          notes: "demo",
        },
        content: { mode: "summary", fetchArticleForAI: false, fullTextLicenseRef: null },
        verified: { at: "2026-11-25", httpStatus: 200, items: 20, newestItemAt: null, notes: "demo" },
        social: { instagram: null, facebook: null, x: null },
        logoUrl: null,
        origin: "catalog",
      } as never;
      tx.insert(sources)
        .values({
          id: s.id,
          name: s.name,
          shortName: s.name,
          region: s.region,
          kind: s.kind,
          homepage: `https://${s.id}.example/`,
          enabled: true,
          weight: s.weight,
          reuse: "snippet+ai+link",
          aiProcessing: "excerpt",
          imageProxy: true,
          robotsCheckedAt: "2026-11-25",
          tosReviewedAt: "2026-11-25",
          origin: "catalog",
          config,
          lastSuccessAt: nowS,
          createdAt: nowS,
          updatedAt: nowS,
        })
        .run();
    }

    const topicIds = new Map<string, string>();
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
        .run();
    }

    DEMO_STORIES.forEach((st, si) => {
      const storyId = newId(now.getTime() - st.minutesAgo * 60_000 + si);
      const first = new Date(now.getTime() - st.minutesAgo * 60_000);
      const last = new Date(first.getTime() + (st.sources.length - 1) * 11 * 60_000);
      const shownTitle = st.neutral ?? st.title;
      const srcNames = st.sources.map((id) => DEMO_SOURCES.find((d) => d.id === id)?.name ?? id).join(" ");
      const slug = slugifyTr(shownTitle);
      const articleIds = st.sources.map((_, ai) => newId(first.getTime() + ai * 11 * 60_000));

      tx.insert(stories)
        .values({
          id: storyId,
          shortId: det8(`story:${st.key}`),
          slug,
          category: st.category,
          region: st.region,
          leadArticleId: articleIds[0],
          firstArticleId: articleIds[0],
          originalTitle: st.title,
          neutralTitle: st.neutral ?? null,
          titleFold: foldTr(shownTitle),
          bodyFold: foldTr(`${shownTitle} ${st.summary ?? st.excerpt} ${srcNames}`),
          articleCount: st.sources.length,
          sourceCount: st.sources.length,
          firstPublishedAt: first.toISOString(),
          lastPublishedAt: last.toISOString(),
          heat: st.heat,
          heatUpdatedAt: nowS,
          popularity: st.heat / 2,
          isBreaking: st.breaking ?? false,
          breakingAt: st.breaking ? last.toISOString() : null,
          isFeatured: st.featured ?? false,
          featuredRank: st.featured ? si + 1 : null,
          sensitiveClass: st.sensitive ?? null,
          electionPolitical: st.election ?? false,
          aiBlocked: Boolean(st.sensitive),
          districts: st.districts ?? [],
          state: "visible",
          indexable: !st.sensitive,
          createdAt: nowS,
          updatedAt: nowS,
        })
        .run();

      st.sources.forEach((srcId, ai) => {
        const id = articleIds[ai] as string;
        const title =
          ai === 0
            ? st.title
            : `${st.title.replace(/!$/, "")} (${DEMO_SOURCES.find((d) => d.id === srcId)?.name})`;
        const aSlug = slugifyTr(title);
        const url = `https://${srcId}.example/haber/${aSlug}`;
        const published = new Date(first.getTime() + ai * 11 * 60_000);
        tx.insert(articles)
          .values({
            id,
            shortId: det8(`article:${st.key}:${srcId}`),
            sourceId: srcId,
            url,
            urlHash: sha256Hex(url),
            slug: aSlug,
            author: demoAuthor(srcId, ai),
            authorKey: authorKeyOf(demoAuthor(srcId, ai)),
            category: st.category,
            region: st.region,
            title,
            ...foldArticleColumns({ title, excerpt: st.excerpt }),
            excerpt: st.excerpt,
            publishedAt: published.toISOString(),
            fetchedAt: published.toISOString(),
            storyId,
            state: "visible",
            sensitiveClass: st.sensitive ?? null,
            indexable: ai === 0 && !st.sensitive,
            electionPolitical: st.election ?? false,
            createdAt: nowS,
            updatedAt: nowS,
          })
          .run();
        if (ai === 0 && !st.sensitive) {
          tx.insert(articleImages)
            .values({
              id: newId(first.getTime() + 1000 + si),
              articleId: id,
              kind: "feed",
              originalUrl: `https://${srcId}.example/img/${aSlug}.jpg`,
              width: 1280,
              height: 720,
              credit: DEMO_SOURCES.find((d) => d.id === srcId)?.name ?? null,
              alt: title,
              allowed: true,
              isPrimary: true,
              createdAt: nowS,
            })
            .run();
        }
        for (const slugT of st.topics) {
          const topicId = topicIds.get(slugT);
          if (topicId) tx.insert(articleTopics).values({ articleId: id, topicId, score: 1 }).run();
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

      for (const slugT of st.topics) {
        const topicId = topicIds.get(slugT);
        if (topicId) tx.insert(storyTopics).values({ storyId, topicId, score: 1, origin: "rule" }).run();
      }
      if (st.summary) {
        tx.insert(aiOutputs)
          .values({
            id: newId(first.getTime() + 5000 + si),
            kind: "summary",
            subjectKind: "story",
            subjectId: storyId,
            inputHash: sha256Hex(`${st.key}:${st.excerpt}`),
            model: "demo-extractive",
            promptVersion: "demo-1",
            status: "ok",
            outputText: st.summary,
            inputArticleIds: articleIds,
            groundingScore: 1,
            gates: [],
            createdAt: nowS,
            updatedAt: nowS,
          })
          .run();
      }
    });

    tx.insert(digests)
      .values({
        id: newId(now.getTime()),
        date: "2026-11-26",
        edition: "morning",
        state: "published",
        title: "Sabah özeti",
        script: "Günaydın. İşte bugünün öne çıkan haberleri.",
        items: DEMO_STORIES.filter((s) => s.featured || s.breaking).map((s) => ({
          storyShortId: det8(`story:${s.key}`),
          headline: s.neutral ?? s.title,
          line: s.summary ?? s.excerpt,
        })),
        whatsappText: "*Sabah özeti*",
        publishedAt: nowS,
        createdAt: nowS,
        updatedAt: nowS,
      })
      .run();
  });

  return { sources: DEMO_SOURCES.length, stories: DEMO_STORIES.length, articles: articleCount };
}

/** Alias used by contract tests. */
export const seedTestData = seedDemo;
