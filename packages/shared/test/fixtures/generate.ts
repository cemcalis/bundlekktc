// Regenerates the golden JSON fixtures: `pnpm exec tsx test/fixtures/generate.ts` (review the diff!).
import { writeFileSync } from "node:fs";
import * as S from "../../src/contract/index";
import { z } from "zod";

const OUT = new URL("./", import.meta.url).pathname;
const T0 = "2026-11-26T08:15:00.000Z";
const T1 = "2026-11-26T09:40:00.000Z";
const src = (id: string, name: string) => ({ id, name, shortName: name, logoUrl: null, kind: "newspaper" });
const img = { src: "/v1/img/abc123/800.webp?sig=deadbeef", srcset: "/v1/img/abc123/400.webp?sig=a 400w, /v1/img/abc123/800.webp?sig=b 800w", width: 800, height: 450, thumbhash: "1QcSHQRnh493V4dIh4eXh1h4kJUI", dominantColor: null, alt: "Girne limanı", credit: "Örnek Gazete", sensitive: false };
const story = {
  id: "01JD8Z3Q6M7V9X2K4P5R8T0WYA", shortId: "k3f9a2xq", slug: "girne-sahil-yolu-calismasi", path: "/haber/girne-sahil-yolu-calismasi-k3f9a2xq",
  category: "gundem", region: "kktc",
  headline: { text: "Girne’de sahil yolu çalışması bu hafta tamamlanıyor", original: "Girne sahil yolunda çalışma sona eriyor!", isAi: true },
  teaser: "Belediye açıklamasına göre sahil yolundaki asfalt çalışması cuma gününe kadar bitecek.",
  image: img, sourceCount: 3, articleCount: 3,
  sources: [src("demo-gazete", "Örnek Gazete"), src("demo-portal", "Örnek Portal")],
  firstReporter: src("demo-gazete", "Örnek Gazete"), firstPublishedAt: T0, updatedAt: T1,
  districts: ["girne"], topics: [{ slug: "girne", kind: "place", name: "Girne", path: "/konu/girne" }],
  leadArticlePath: "/gundem/girne-sahil-yolunda-calisma-sona-eriyor-a1b2c3d4", heat: 72,
  flags: { breaking: false, featured: true, updated: true, sensitive: null, hasAiSummary: true, election: false },
  reason: { kind: "follow-district", label: "İlçeniz: Girne", ref: "girne" },
};
const article = {
  id: "01JD8Z3Q6M7V9X2K4P5R8T0WYB", shortId: "a1b2c3d4", slug: "girne-sahil-yolunda-calisma-sona-eriyor", path: "/gundem/girne-sahil-yolunda-calisma-sona-eriyor-a1b2c3d4",
  category: "gundem", region: "kktc", source: src("demo-gazete", "Örnek Gazete"),
  headline: { text: "Girne sahil yolunda çalışma sona eriyor", original: "Girne sahil yolunda çalışma sona eriyor!", isAi: false },
  excerpt: "Girne Belediyesi, sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.",
  image: img, publishedAt: T0, sensitive: null,
  story: { shortId: "k3f9a2xq", slug: "girne-sahil-yolu-calismasi", path: story.path, headline: story.headline.text, sourceCount: 3 },
};
const ai = (text: string | null, state = "ok", label = "AI özeti", reason: string | null = null) => ({ state, text, label, generatedAt: text ? T1 : null, reason });
const seo = { title: "Girne sahil yolunda çalışma sona eriyor | Ada", description: "Girne Belediyesi, sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.", canonical: "https://adahaber.example" + article.path, robots: "index,follow,max-image-preview:large,max-snippet:-1", indexable: true, ogImage: "https://adahaber.example/og/a1b2c3d4.png", hreflang: [{ lang: "tr", href: "https://adahaber.example" + article.path }, { lang: "x-default", href: "https://adahaber.example" + article.path }] };
const outbound = { url: "https://demo-gazete.example/haber/girne-sahil-yolu", ctaUrl: "https://demo-gazete.example/haber/girne-sahil-yolu?utm_source=ada&utm_medium=referral&utm_campaign=news", domain: "demo-gazete.example", rel: "noopener" };
const listMeta = { kind: "category", slug: "gundem", title: "Gündem", description: "KKTC gündem haberleri.", path: "/gundem", total: 120, seo: { ...seo, title: "Gündem haberleri | Ada", canonical: "https://adahaber.example/gundem" } };
const svcBase = { source: "Örnek Kurum", sourceUrl: "https://kurum.example/veri", fetchedAt: T1, stale: false };

const fixtures: Record<string, [z.ZodType, unknown]> = {
  "config": [S.ConfigResponseSchema, {
    apiVersion: "0.1.0", serverTime: T1, brand: { name: "Ada", taglineTr: "Adanın nabzı, cebinde.", taglineEn: "The island's pulse, in your pocket.", domain: "adahaber.example", socials: { instagram: "https://instagram.com/adahaber.example" } },
    timeZone: "Europe/Nicosia", locales: [{ code: "tr", nativeName: "Türkçe", dir: "ltr", complete: true }, { code: "ar", nativeName: "العربية", dir: "rtl", complete: false }], defaultLocale: "tr",
    regions: [{ id: "kktc", label: { tr: "KKTC", en: "Northern Cyprus" } }], categories: [{ slug: "gundem", label: { tr: "Gündem", en: "News" }, colorKey: "category.gundem", icon: "newspaper" }],
    districts: [{ id: "girne", kind: "district", label: { tr: "Girne", en: "Kyrenia" }, parent: "girne", lat: 35.3396, lon: 33.3205 }], topics: [{ slug: "saglik", kind: "theme", label: { tr: "Sağlık", en: "Health" } }],
    tabs: [{ id: "akis", enabled: true }, { id: "rehber", enabled: true }, { id: "kesfet", enabled: true }, { id: "kisa", enabled: false }, { id: "ara", enabled: true }, { id: "ben", enabled: true }],
    features: { askNews: false, shortMode: false, pushMobile: true, pushWeb: false, digestAudio: true, ads: false, sponsors: false, electionMode: false, aiSummaries: true, analytics: true },
    electionBanner: null, minVersions: { ios: "1.0.0", android: "1.0.0", web: null }, limits: { excerptDisplay: 180, maxPushPerDay: 3, historyMax: 200, bookmarksMax: 500 },
    outbound: { rel: "noopener", utm: { utm_source: "ada", utm_medium: "referral", utm_campaign: "news" } }, legal: { privacy: "/gizlilik", terms: "/kullanim-kosullari" }, publicKeys: { vapid: null } }],
  "story-card": [S.StoryCardSchema, story],
  "story-listing": [S.StoryListingSchema, { items: [story], nextCursor: "eyJ0IjoxNzk1fQ", meta: listMeta }],
  "article-card": [S.ArticleCardSchema, article],
  "article-listing": [S.ArticleListingSchema, { items: [article], nextCursor: null, meta: { ...listMeta, kind: "archive", slug: "2026-11-26", title: "26 Kasım 2026 arşivi", path: "/arsiv/2026/11/26" } }],
  "home-feed": [S.HomeFeedSchema, { generatedAt: T1, region: "kktc", district: "girne", electionBanner: null, sections: [
    { type: "highlights", id: "highlights", title: "Öne Çıkanlar", stories: [story] },
    { type: "digest", id: "digest-morning", title: "Günün Özeti", edition: "morning", date: "2026-11-26", itemCount: 6, path: "/ozet/2026-11-26/sabah" },
    { type: "latest", id: "latest", title: "En yeni", stories: [story], nextCursor: "eyJ0IjoxNzk1fQ" },
    { type: "services", id: "services", title: "Rehber", tiles: ["weather", "fx", "pharmacy"] } ] }],
  "story-detail": [S.StoryDetailSchema, { ...story, summary: ai("Girne Belediyesi’ne göre sahil yolundaki asfalt çalışması cuma gününe kadar tamamlanacak."), whyItMatters: null,
    keyPoints: [{ text: "Çalışma cuma gününe kadar sürecek.", evidence: ["a1b2c3d4"] }], synthesis: ["Örnek Gazete’ye göre çalışma bu hafta bitecek."], synthesisLabel: ai(null, "extractive", "AI özeti", "thin"),
    timeline: [{ at: T0, articleShortId: "a1b2c3d4", sourceId: "demo-gazete", sourceName: "Örnek Gazete", headline: article.headline.original, path: article.path }],
    sources: [{ source: src("demo-gazete", "Örnek Gazete"), article, isFirst: true, outbound }],
    headlineComparison: [{ source: src("demo-gazete", "Örnek Gazete"), headline: article.headline.original, path: article.path }], related: [],
    breadcrumbs: [{ name: "Ana sayfa", path: "/" }, { name: "Gündem", path: "/gundem" }], seo: { ...seo, canonical: "https://adahaber.example" + story.path }, electionNotice: null, correction: null }],
  "article-detail": [S.ArticleDetailSchema, { ...article, updatedAt: T1, author: null, districts: ["girne"], topics: [{ slug: "girne", kind: "place", name: "Girne", path: "/konu/girne" }],
    summary: ai("Girne Belediyesi sahil yolundaki asfalt çalışmasının cuma gününe kadar biteceğini duyurdu."), whyItMatters: null, keyPoints: [], body: [], outbound, related: [article],
    breadcrumbs: [{ name: "Ana sayfa", path: "/" }, { name: "Gündem", path: "/gundem" }], seo, correction: null }],
  "source": [S.PublicSourceSchema, { id: "demo-gazete", name: "Örnek Gazete", shortName: "Örnek Gazete", region: "kktc", country: "KKTC", lang: "tr", kind: "newspaper", homepage: "https://demo-gazete.example/", logoUrl: null, defaultCategory: "gundem", weight: 0.8, social: { instagram: null, facebook: null, x: null }, linkOnly: false, lastItemAt: T0, articleCount7d: 120 }],
  "search": [S.SearchResponseSchema, { q: "kibris", stories: [story], articles: [article], sources: [], topics: [], nextCursor: null, total: 2 }],
  "suggest": [S.SuggestResponseSchema, { q: "gir", suggestions: [{ kind: "district", text: "Girne", path: "/ilce/girne" }, { kind: "query", text: "girne belediyesi", path: null }] }],
  "weather": [S.WeatherSchema, { district: "girne", ...svcBase, current: { tempC: 18.4, feelsLikeC: 17.9, humidityPct: 64, windKph: 12, condition: "partly-cloudy", conditionLabel: "Parçalı bulutlu" }, hourly: [{ at: T1, tempC: 18, condition: "partly-cloudy", precipProbPct: 10 }], daily: [{ date: "2026-11-26", minC: 12, maxC: 19, condition: "cloudy", precipProbPct: 20 }] }],
  "fx": [S.FxSchema, { base: "TRY", ...svcBase, rates: [{ code: "USD", buy: 42.1, sell: 42.4, mid: 42.25, changePct: 0.12 }, { code: "GBP", buy: null, sell: null, mid: 56.2, changePct: null }] }],
  "gold": [S.GoldSchema, { ...svcBase, items: [{ kind: "gram", buy: 5400, sell: 5450, changePct: -0.3 }] }],
  "prayer": [S.PrayerSchema, { district: "lefkosa", date: "2026-11-26", ...svcBase, method: "kktc-dib-official", times: { imsak: "05:21", gunes: "06:50", ogle: "11:42", ikindi: "14:27", aksam: "16:31", yatsi: "17:55" }, next: { name: "ikindi", at: "2026-11-26T12:27:00.000Z" } }],
  "pharmacies": [S.PharmaciesSchema, { district: "girne", date: "2026-11-26", ...svcBase, verifiedAt: T1, items: [{ name: "Örnek Eczanesi", district: "girne", address: "Atatürk Cd. 1, Girne", phone: "+90 392 000 00 00", lat: null, lon: null, from: null, to: null, note: null }] }],
  "holidays": [S.HolidaysSchema, { year: 2026, ...svcBase, items: [{ date: "2026-04-23", endDate: null, nameTr: "Ulusal Egemenlik ve Çocuk Bayramı", nameEn: "National Sovereignty and Children's Day", kind: "national" }] }],
  "emergency": [S.EmergencySchema, { ...svcBase, items: [{ key: "emergency", nameTr: "Acil", nameEn: "Emergency", number: "112", note: null, verifiedAt: "2026-11-25" }] }],
  "outages": [S.OutagesSchema, { ...svcBase, items: [] }],
  "digest": [S.DigestSchema, { id: "dg_20261126_morning", date: "2026-11-26", edition: "morning", title: "Sabah özeti", state: "ok", aiLabel: "AI özeti", script: "Günaydın. İşte bugünün öne çıkan haberleri.", locale: "tr-TR", estimatedSeconds: 95, items: [{ storyShortId: "k3f9a2xq", path: story.path, headline: story.headline.text, line: "Girne sahil yolundaki çalışma cuma günü bitiyor.", sourceCount: 3 }], whatsappText: "*Sabah özeti*\n1. Girne sahil yolu\nhttps://adahaber.example/l/abc", publishedAt: T1, path: "/ozet/2026-11-26/sabah" }],
  "device-create": [S.DeviceCreateSchema, { platform: "ios", locale: "tr", appVersion: "1.0.0" }],
  "device-created": [S.DeviceCreatedSchema, { deviceId: "01JD8Z3Q6M7V9X2K4P5R8T0WYC", token: "adt_test_token_not_secret", createdAt: T1, prefs: S.PrefsSchema.parse({}) }],
  "profile": [S.ProfileSchema, { deviceId: "01JD8Z3Q6M7V9X2K4P5R8T0WYC", createdAt: T0, lastSeenAt: T1, prefs: S.PrefsSchema.parse({ district: "girne" }), follows: [{ kind: "source", ref: "demo-gazete", createdAt: T0 }], mutes: [], counts: { bookmarks: 1, history: 2, pushTokens: 0 } }],
  "device-export": [S.DeviceExportSchema, { schema: "ada.export.v1", exportedAt: T1, device: { deviceId: "01JD8Z3Q6M7V9X2K4P5R8T0WYC", platform: "ios", createdAt: T0, lastSeenAt: T1, appVersion: "1.0.0" }, prefs: S.PrefsSchema.parse({}), follows: [], mutes: [], bookmarks: [{ subject: "story", shortId: "k3f9a2xq", path: story.path, headline: story.headline.text, excerpt: story.teaser, sourceName: "Örnek Gazete", savedAt: T1 }], history: [{ subject: "story", shortId: "k3f9a2xq", readAt: T1 }], pushTokens: [{ kind: "expo", platform: "ios", createdAt: T0, tokenSuffix: "x9Qz" }] }],
  "push-token": [S.PushTokenInputSchema, { kind: "expo", token: "ExponentPushToken[abcdefghij]", platform: "android" }],
  "ask-request": [S.AskRequestSchema, { question: "Bugün Girne’de yol çalışması var mı?", region: "kktc", district: "girne", locale: "tr", consent: true }],
  "ask-answered": [S.AskResponseSchema, { state: "answered", answer: "Örnek Gazete’ye göre sahil yolundaki çalışma cuma günü tamamlanacak.", refusal: null, citations: [{ storyShortId: "k3f9a2xq", path: story.path, headline: story.headline.text, sourceName: "Örnek Gazete", publishedAt: T0 }], label: "AI yanıtı", pointer: null, generatedAt: T1 }],
  "ask-refused": [S.AskResponseSchema, { state: "refused", answer: null, refusal: "election", citations: [], label: "AI yanıtı", pointer: "Resmî sonuçlar için Yüksek Seçim Kurulu’nu izleyin.", generatedAt: T1 }],
  "event-batch": [S.EventBatchSchema, { analyticsId: "5b0f6c2e-8a41-4a57-9c1a-1f3c2d4e5f60", sessionId: "s_8f3a2c1d", platform: "web", appVersion: "1.0.0", events: [{ name: "story_open", at: T1, props: { shortId: "k3f9a2xq", surface: "feed", position: 2 } }] }],
  "report": [S.ReportCreateSchema, { targetKind: "ai_text", targetShortId: "k3f9a2xq", aiKind: "summary", reason: "wrong_fact", note: "Tarih hatalı." }],
  "takedown": [S.TakedownCreateSchema, { requesterName: "Ayşe Yılmaz", requesterEmail: "editor@demo-gazete.example", organization: "Örnek Gazete", role: "Yayın yönetmeni", sourceId: "demo-gazete", scope: ["no_ai", "no_images"], message: "Lütfen yapay zekâ özetini ve görselleri kaldırın.", affirmAuthority: true }],
  "takedown-ack": [S.TakedownAckSchema, { id: "01JD8Z3Q6M7V9X2K4P5R8T0WYD", receivedAt: T1, acknowledgeBy: "2026-11-26T21:40:00.000Z", interimMeasureBy: "2026-11-27T09:40:00.000Z" }],
  "error": [S.ErrorResponseSchema, { error: { code: "not_found", message: "Haber bulunamadı", requestId: "7d0c1c1e" } }],
};
for (const [name, [schema, value]] of Object.entries(fixtures)) {
  const parsed = schema.parse(value);
  writeFileSync(`${OUT}${name}.json`, `${JSON.stringify(parsed, null, 2)}\n`);
}
console.log("wrote", Object.keys(fixtures).length);
