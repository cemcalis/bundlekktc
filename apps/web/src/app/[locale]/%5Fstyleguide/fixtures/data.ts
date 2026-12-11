import type { ArticleCard, CategorySlug, ImageRef, SourceRef, StoryCard } from "@ada/shared";

/** Fixed clock so screenshots are stable: 2026-11-26 12:00 UTC. */
export const NOW = Date.parse("2026-11-26T12:00:00Z");
const iso = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();

export const SOURCES: SourceRef[] = [
  { id: "kibris-postasi", name: "Kıbrıs Postası", shortName: "Kıbrıs Postası", logoUrl: null, kind: "newspaper" },
  { id: "brt", name: "BRT Haber", shortName: "BRT", logoUrl: null, kind: "broadcaster" },
  { id: "yeni-duzen", name: "Yenidüzen", shortName: "Yenidüzen", logoUrl: null, kind: "newspaper" },
  { id: "haber-kibris", name: "Haber Kıbrıs", shortName: "Haber Kıbrıs", logoUrl: null, kind: "portal" },
  { id: "gundem-kibris", name: "Gündem Kıbrıs", shortName: "Gündem Kıbrıs", logoUrl: null, kind: "portal" },
];
const src = (i: number): SourceRef => SOURCES[i % SOURCES.length] as SourceRef;

const PALETTES: Record<string, [string, string, string, string]> = {
  sea: ["#BFE3EE", "#5BA9C4", "#1F6E89", "#0B3B4D"],
  dusk: ["#F7D9B0", "#E58A5B", "#8A4B6B", "#2E2A4F"],
  field: ["#E9EBC4", "#A7C26A", "#5E8B3A", "#27421F"],
  stone: ["#EDE6D6", "#C9B99A", "#8A7757", "#3F3626"],
};

/** Photo-like placeholder (sky, sun, hills, sea) as a data URI: lets visual QA run offline. */
export function fixtureImage(seed: keyof typeof PALETTES | string, alt: string, extra: Partial<ImageRef> = {}): ImageRef {
  const p = PALETTES[seed] ?? PALETTES.sea;
  const [a, b, c, d] = p as [string, string, string, string];
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 750'><defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='1200' height='750' fill='url(#s)'/><circle cx='880' cy='230' r='70' fill='#FFF6DD' opacity='.9'/><path d='M0 470 C200 380 360 430 560 400 S980 360 1200 440 V750 H0Z' fill='${c}'/><path d='M0 560 C240 500 420 560 640 530 S1000 500 1200 560 V750 H0Z' fill='${d}'/><path d='M0 650 C200 630 400 670 600 650 S1000 630 1200 660 V750 H0Z' fill='${a}' opacity='.35'/></svg>`;
  return {
    src: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    srcset: null,
    width: 1200,
    height: 750,
    thumbhash: null,
    dominantColor: b,
    alt,
    credit: null,
    sensitive: false,
    ...extra,
  };
}

function story(
  n: number,
  category: CategorySlug,
  title: string,
  teaser: string,
  opts: Partial<StoryCard> & { img?: string | null; original?: string; minAgo?: number; n?: number } = {},
): StoryCard {
  const { img = "sea", original, minAgo = 12 * n, n: count = 3, flags, ...rest } = opts;
  return {
    id: `01FIXTURE${n}`,
    shortId: `abcd${String(1000 + n)}`.slice(0, 8),
    slug: `fixture-${n}`,
    path: `/haber/fixture-${n}-abcd${1000 + n}`,
    category,
    region: "kktc",
    headline: { text: title, original: original ?? title, isAi: original !== undefined },
    teaser,
    image: img ? fixtureImage(img, title) : null,
    sourceCount: count,
    articleCount: count + 1,
    sources: [src(n), src(n + 1), src(n + 2)].slice(0, Math.min(3, count)),
    firstReporter: null,
    firstPublishedAt: iso(minAgo + 30),
    updatedAt: iso(minAgo),
    districts: [],
    topics: [],
    leadArticlePath: `/${category}/fixture-${n}-abcd${1000 + n}`,
    heat: 50,
    flags: {
      breaking: false,
      featured: false,
      updated: false,
      sensitive: null,
      hasAiSummary: true,
      election: false,
      ...flags,
    },
    reason: null,
    ...rest,
  };
}

export const STORIES = {
  hero: story(1, "gundem", "Lefkoşa'da yeni trafik düzenlemesi yarın başlıyor: ana arterlerde tek yön uygulaması", "Belediye, şehir merkezindeki yoğunluğu azaltmak için kademeli bir plan açıkladı.", { img: "sea", minAgo: 8, n: 5, original: "Lefkoşa trafiğinde köklü değişiklik: Girne Caddesi tek yön oluyor" }),
  standard: story(2, "ekonomi", "Turizm gelirleri ilk on ayda geçen yılın yüzde 14 üzerine çıktı", "Otel doluluk oranları sonbaharda da yüksek seyrini korudu; Girne ve Gazimağusa öne çıktı.", { img: "dusk", minAgo: 35 }),
  noImage: story(3, "siyaset", "Meclis'te bütçe görüşmeleri bu hafta tamamlanacak", "Komite raporu genel kurula sunuldu; oylama perşembe günü bekleniyor.", { img: null, minAgo: 95, n: 2 }),
  sensitive: {
    ...story(4, "yasam", "Kıyıda bulunan nesne için uzmanlar uyarıda bulundu", "Yetkililer vatandaşları sahilde dikkatli olmaya çağırdı.", { img: "stone", minAgo: 140, n: 1 }),
    image: fixtureImage("stone", "Kıyı", { sensitive: true }),
  } as StoryCard,
  spor: story(5, "spor", "Süper Lig'de haftanın maçı: Gazimağusa derbisi pazar günü oynanacak", "Takımlar kadro eksiklikleriyle sahaya çıkacak.", { img: "field", minAgo: 200, n: 4 }),
  tech: story(6, "teknoloji", "Üniversite ekibi güneş enerjili tuz arıtma prototipini tanıttı", "Prototip, günde 500 litre içme suyu üretebiliyor.", { img: "sea", minAgo: 260, n: 2 }),
  magazin: story(7, "magazin", "Kuzey Kıbrıs Film Festivali'nin programı belli oldu", "Festival, yedi gün boyunca üç farklı mekânda sürecek.", { img: null, minAgo: 320, n: 2 }),
  dunya: story(8, "dunya", "AB zirvesinde enerji paketi için uzlaşma sağlandı", "Liderler, kış öncesi depolama hedeflerinde mutabık kaldı.", { img: null, minAgo: 400, n: 6 }),
  breaking: story(9, "gundem", "Girne-Lefkoşa yolunda zincirleme kaza: yol geçici olarak trafiğe kapatıldı", "Ekipler olay yerinde; alternatif güzergâh olarak eski Girne yolu kullanılıyor.", { img: null, minAgo: 3, n: 3, flags: { breaking: true, featured: false, updated: true, sensitive: null, hasAiSummary: true, election: false } }),
  compact1: story(10, "ekonomi", "Akaryakıt fiyatlarına yeni zam geldi", "Benzin litresi 1,2 lira arttı.", { img: "dusk", minAgo: 55, n: 3 }),
  compact2: story(11, "yasam", "Hafta sonu hava durumu: yağışlı ve serin", "Sıcaklıklar mevsim normallerinin altında seyredecek.", { img: "sea", minAgo: 110, n: 2 }),
  compact3: story(12, "spor", "Basketbol liginde lider değişti", "Zirve yarışı son haftalara taşındı.", { img: "field", minAgo: 190, n: 1 }),
};

export const ARTICLE: ArticleCard = {
  id: "01ARTICLE1",
  shortId: "wxyz1234",
  slug: "otel-doluluk-oranlari",
  path: "/ekonomi/otel-doluluk-oranlari-wxyz1234",
  category: "ekonomi",
  region: "kktc",
  source: SOURCES[0] as SourceRef,
  headline: { text: "Otel doluluk oranları sonbaharda yüzde 78'e ulaştı", original: "Oteller sonbaharı dolu kapattı", isAi: true },
  excerpt: "Turizm Platformu verilerine göre Kasım ayı doluluk oranları geçen yılın üzerinde seyrediyor ve Girne bölgesi öne çıkıyor.",
  image: fixtureImage("dusk", "Otel"),
  publishedAt: iso(42),
  sensitive: null,
  story: null,
};

export const COVERAGE = [
  { source: src(0), publisherHeadline: "Lefkoşa'da trafik düzeni değişiyor", neutralHeadline: "Lefkoşa'da ana arterlerde tek yön uygulaması yarın başlıyor", path: "/ekonomi/a-aaaa1111", publishedAt: iso(95), isFirst: true },
  { source: src(1), publisherHeadline: "Girne Caddesi'nde yeni dönem: tek yön geliyor", neutralHeadline: "Girne Caddesi tek yöne dönüştürülüyor", path: "/ekonomi/b-bbbb2222", publishedAt: iso(70) },
  { source: src(2), publisherHeadline: "Belediyeden trafik açıklaması", neutralHeadline: "Belediye, kademeli trafik planını duyurdu", path: "/ekonomi/c-cccc3333", publishedAt: iso(48) },
  { source: src(3), publisherHeadline: "Sürücüler dikkat! Yarın başlıyor", neutralHeadline: "Yeni düzenleme yarın sabah yürürlüğe giriyor", path: "/ekonomi/d-dddd4444", publishedAt: iso(30) },
  { source: src(4), publisherHeadline: "Lefkoşa trafiğinde yeni plan", neutralHeadline: "Şehir merkezi için yeni trafik planı açıklandı", path: "/ekonomi/e-eeee5555", publishedAt: iso(12) },
];

export const TIMELINE = [
  { at: iso(12), text: "Belediye düzenlemenin yarın sabah 06.00'da başlayacağını doğruladı.", sourceName: "Gündem Kıbrıs" },
  { at: iso(48), text: "Güzergâh haritası ve alternatif yollar kamuoyuyla paylaşıldı.", sourceName: "Yenidüzen", path: "/gundem/c-cccc3333" },
  { at: iso(70), text: "Girne Caddesi'nin tek yöne çevrileceği ilk kez duyuruldu.", sourceName: "BRT", path: "/gundem/b-bbbb2222" },
  { at: iso(95), text: "Meclis komitesi trafik planını onayladı.", sourceName: "Kıbrıs Postası" },
  { at: iso(180), text: "Belediye meclisi olağanüstü toplandı.", sourceName: "Haber Kıbrıs" },
];

export const KEY_POINTS = [
  { text: "Uygulama yarın sabah 06.00'da Girne Caddesi ve çevresinde başlayacak.", evidence: ["aaaa1111", "bbbb2222"] },
  { text: "Belediyeye göre plan üç aşamada ve altı ayda tamamlanacak.", evidence: ["cccc3333"] },
  { text: "Esnaf odası, yükleme saatleri için ek düzenleme istedi.", evidence: ["dddd4444"] },
];
export const EVIDENCE = {
  aaaa1111: { source: src(0), title: "Lefkoşa'da trafik düzeni değişiyor", excerpt: "Belediye Başkanlığı, yarından itibaren geçerli olacak yeni düzeni açıkladı." },
  bbbb2222: { source: src(1), title: "Girne Caddesi'nde yeni dönem", excerpt: "Caddenin tek yön olacağı belirtildi." },
  cccc3333: { source: src(2), title: "Belediyeden trafik açıklaması", excerpt: "Planın üç aşamada uygulanacağı kaydedildi." },
  dddd4444: { source: src(3), title: "Sürücüler dikkat", excerpt: "Esnaf odası yükleme saatlerine ilişkin talepte bulundu." },
};
