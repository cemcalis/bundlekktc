import { type CategorySlug, DISTRICTS, foldTr } from "@ada/shared";

/**
 * Keyword lexicon (folded tr + en). A stem of >= 4 chars matches any token starting with it (Turkish
 * suffixes); shorter entries match whole tokens; entries containing a space match as phrases.
 */
const LEXICON: Record<Exclude<CategorySlug, "gundem">, string[]> = {
  siyaset: [
    "meclis",
    "hukumet",
    "bakanlar kurulu",
    "baskan",
    "bakan",
    "milletvekili",
    "secim",
    "oy",
    "sandik",
    "parti",
    "ubp",
    "ctp",
    "dp",
    "tdp",
    "ydp",
    "bkp",
    "cumhurbaskan",
    "basbakan",
    "ustel",
    "erhurman",
    "tufan erhurman",
    "muhalefet",
    "iktidar",
    "koalisyon",
    "siyasi",
    "siyaset",
    "politik",
    "diplomasi",
    "muzakere",
    "cozum",
    "anayasa",
    "yasa tasarisi",
    "kanun",
    "genel kurul",
    "adaylik",
    "aday",
    "kampanya",
    "miting",
    "senator",
    "parliament",
    "government",
    "minister",
    "election",
    "political",
    "politic",
    "president",
    "talks",
    "negotiat",
    "coalition",
    "opposition",
    "party",
  ],
  ekonomi: [
    "ekonomi",
    "ekonomik",
    "dolar",
    "euro",
    "sterlin",
    "altin",
    "borsa",
    "enflasyon",
    "faiz",
    "ihracat",
    "ithalat",
    "vergi",
    "maas",
    "asgari ucret",
    "zam",
    "fiyat",
    "banka",
    "kredi",
    "yatirim",
    "sirket",
    "ticaret",
    "esnaf",
    "tuketici",
    "butce",
    "mali",
    "kur",
    "doviz",
    "akaryakit",
    "benzin",
    "motorin",
    "elektrik zammi",
    "isci",
    "sendika",
    "issizlik",
    "emlak",
    "konut",
    "ihale",
    "turizm",
    "otel",
    "kalkinma",
    "sanayi",
    "tarim",
    "hayat pahaliligi",
    "economy",
    "economic",
    "inflation",
    "tax",
    "budget",
    "bank",
    "prices",
    "price",
    "investment",
    "market",
    "business",
    "tourism",
    "wages",
    "salary",
    "trade",
    "exports",
    "fuel",
    "unemployment",
    "property",
  ],
  spor: [
    "mac",
    "gol",
    "lig",
    "futbol",
    "basketbol",
    "voleybol",
    "sampiyon",
    "transfer",
    "teknik direktor",
    "takim",
    "stadyum",
    "hakem",
    "kupa",
    "turnuva",
    "antrenor",
    "sporcu",
    "oyuncu",
    "puan durumu",
    "super lig",
    "federasyon",
    "ktff",
    "galibiyet",
    "maglubiyet",
    "beraberlik",
    "forvet",
    "kaleci",
    "olimpiyat",
    "atletizm",
    "yuzme",
    "tenis",
    "match",
    "goal",
    "league",
    "football",
    "basketball",
    "volleyball",
    "champion",
    "coach",
    "stadium",
    "referee",
    "cup",
    "tournament",
    "player",
    "players",
    "score",
    "scored",
    "sport",
    "sports",
  ],
  teknoloji: [
    "teknoloji",
    "yapay zeka",
    "yazilim",
    "uygulama",
    "telefon",
    "iphone",
    "android",
    "uzay",
    "nasa",
    "bilim",
    "siber",
    "robot",
    "internet",
    "bilgisayar",
    "dijital",
    "algoritma",
    "veri",
    "mobil",
    "oyun",
    "yarisi",
    "elektrikli arac",
    "batarya",
    "cip",
    "islemci",
    "google",
    "apple",
    "microsoft",
    "tesla",
    "spacex",
    "arastirma",
    "kesif",
    "gezegen",
    "technology",
    "artificial intelligence",
    "software",
    "app",
    "smartphone",
    "space",
    "science",
    "cyber",
    "digital",
    "chatbot",
    "scientists",
    "research",
  ],
  yasam: [
    "saglik",
    "hastane",
    "doktor",
    "hastalik",
    "grip",
    "asi",
    "beslenme",
    "diyet",
    "egitim",
    "okul",
    "universite",
    "ogrenci",
    "ogretmen",
    "sinav",
    "cevre",
    "iklim",
    "hava durumu",
    "yagmur",
    "kar",
    "sicak",
    "tatil",
    "seyahat",
    "cocuk",
    "aile",
    "kadin",
    "yasam",
    "trafik",
    "ulasim",
    "kultur",
    "nobetci",
    "eczane",
    "belediye",
    "su kesintisi",
    "elektrik kesintisi",
    "hayvan",
    "barinak",
    "gonullu",
    "etkinlik",
    "festival",
    "health",
    "hospital",
    "doctor",
    "school",
    "students",
    "education",
    "weather",
    "environment",
    "climate",
    "lifestyle",
    "children",
    "family",
    "women",
  ],
  magazin: [
    "unlu",
    "sarki",
    "konser",
    "film",
    "dizi",
    "sinema",
    "sanatci",
    "album",
    "tiyatro",
    "sergi",
    "kitap",
    "roman",
    "sair",
    "yonetmen",
    "oyuncu",
    "gala",
    "dugun",
    "bosanma",
    "magazin",
    "kirmizi hali",
    "moda",
    "guzellik",
    "juri",
    "yarisma",
    "eurovision",
    "tv programi",
    "dizisi",
    "sahne",
    "muzik",
    "kultur sanat",
    "opera",
    "bale",
    "celebrity",
    "singer",
    "concert",
    "movie",
    "series",
    "cinema",
    "artist",
    "album",
    "exhibition",
    "theatre",
    "actor",
    "actress",
    "music",
    "book",
  ],
  dunya: [
    "abd",
    "rusya",
    "ukrayna",
    "gazze",
    "israil",
    "iran",
    "avrupa birligi",
    "ab",
    "nato",
    "trump",
    "putin",
    "cin",
    "japonya",
    "almanya",
    "fransa",
    "ingiltere",
    "yunanistan",
    "gkry",
    "gksy",
    "rum",
    "hindistan",
    "suriye",
    "irak",
    "afganistan",
    "bm",
    "birlesmis milletler",
    "dunya",
    "uluslararasi",
    "kuresel",
    "savas",
    "ateskes",
    "deprem",
    "tayfun",
    "kasirga",
    "biden",
    "harris",
    "macron",
    "erdogan",
    "ankara",
    "turkiye",
    "bruksel",
    "russia",
    "ukraine",
    "gaza",
    "israel",
    "china",
    "world",
    "global",
    "war",
    "ceasefire",
    "european union",
    "united nations",
    "washington",
    "moscow",
  ],
};

export interface Classification {
  category: CategorySlug | null;
  confidence: number;
  scores: Record<string, number>;
}

function tokens(folded: string): string[] {
  return folded.split(/[^a-z0-9]+/).filter(Boolean);
}

const prepared = Object.entries(LEXICON).map(([cat, list]) => ({
  cat: cat as CategorySlug,
  words: list.map(foldTr).filter((w) => !w.includes(" ")),
  phrases: list.map(foldTr).filter((w) => w.includes(" ")),
}));

function scoreText(folded: string, toks: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { cat, words, phrases } of prepared) {
    let s = 0;
    for (const w of words) {
      const stem = w.length >= 4;
      for (const t of toks) {
        if (t === w || (stem && t.startsWith(w) && t.length <= w.length + 5)) {
          s += 1;
          break;
        }
      }
    }
    for (const p of phrases) if (folded.includes(p)) s += 1.5;
    out[cat] = s;
  }
  return out;
}

/**
 * Keyword classifier over headline (weight 2) and excerpt (weight 1). Returns category null when the
 * best score is below `minScore` or the margin to the runner-up is too small.
 */
export function classifyCategory(
  title: string,
  excerpt = "",
  opts: { threshold?: number } = {},
): Classification {
  const tf = foldTr(title);
  const ef = foldTr(excerpt);
  const ts = scoreText(tf, tokens(tf));
  const es = ef ? scoreText(ef, tokens(ef)) : {};
  const scores: Record<string, number> = {};
  for (const k of Object.keys(ts)) scores[k] = (ts[k] ?? 0) * 2 + (es[k] ?? 0);
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [best, bestScore = 0] = ranked[0] ?? [];
  const second = ranked[1]?.[1] ?? 0;
  const confidence = bestScore <= 0 ? 0 : Math.min(1, (bestScore - second * 0.6) / (bestScore + 2));
  const threshold = opts.threshold ?? 0.45;
  if (!best || bestScore < 2 || confidence < threshold) return { category: null, confidence, scores };
  return { category: best as CategorySlug, confidence, scores };
}

/** Feed-supplied category names (tr/en) mapped to taxonomy slugs. */
const TERM_MAP: Record<string, CategorySlug> = {
  gundem: "gundem",
  kibris: "gundem",
  haber: "gundem",
  haberler: "gundem",
  guncel: "gundem",
  "son dakika": "gundem",
  news: "gundem",
  cyprus: "gundem",
  local: "gundem",
  yerel: "gundem",
  manset: "gundem",
  asayis: "gundem",
  siyaset: "siyaset",
  politika: "siyaset",
  politics: "siyaset",
  "turkish cypriot": "siyaset",
  ekonomi: "ekonomi",
  economy: "ekonomi",
  business: "ekonomi",
  finans: "ekonomi",
  finance: "ekonomi",
  "is dunyasi": "ekonomi",
  spor: "spor",
  sport: "spor",
  sports: "spor",
  futbol: "spor",
  basketbol: "spor",
  voleybol: "spor",
  teknoloji: "teknoloji",
  technology: "teknoloji",
  tech: "teknoloji",
  bilim: "teknoloji",
  "bilim teknoloji": "teknoloji",
  science: "teknoloji",
  "bilim ve teknoloji": "teknoloji",
  yasam: "yasam",
  saglik: "yasam",
  health: "yasam",
  egitim: "yasam",
  education: "yasam",
  lifestyle: "yasam",
  "yasam saglik": "yasam",
  cevre: "yasam",
  kadin: "yasam",
  magazin: "magazin",
  kultur: "magazin",
  "kultur sanat": "magazin",
  sanat: "magazin",
  entertainment: "magazin",
  arts: "magazin",
  culture: "magazin",
  "kultur-sanat": "magazin",
  dunya: "dunya",
  world: "dunya",
  international: "dunya",
  "dunya haberleri": "dunya",
  turkiye: "dunya",
};

/** Map free-text feed categories to a taxonomy slug; first confident hit wins. null if none map. */
export function mapFeedTerms(terms: string[]): CategorySlug | null {
  let generic: CategorySlug | null = null;
  for (const raw of terms) {
    const key = foldTr(raw)
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const hit = TERM_MAP[key];
    if (!hit) continue;
    if (hit === "gundem") generic ??= hit;
    else return hit;
  }
  return generic;
}

// ---- places ----
const EXTRA_ALIASES: Record<string, string[]> = {
  lefkosa: ["nicosia", "lefkosa"],
  girne: ["kyrenia"],
  gazimagusa: ["magusa", "famagusta"],
  guzelyurt: ["morphou"],
  iskele: ["trikomo", "trikomi"],
  lefke: ["lefka"],
};

interface PlaceEntry {
  id: string;
  parent: string;
  names: string[];
}
const PLACES: PlaceEntry[] = DISTRICTS.map((d) => ({
  id: d.id,
  parent: d.parent,
  names: [...new Set([foldTr(d.tr), foldTr(d.en), d.id, ...(EXTRA_ALIASES[d.id] ?? [])])],
}));

/**
 * District/town ids mentioned in the text (diacritic-free variants and Turkish case suffixes such as
 * "Girne'de", "Lefkoşa'daki"). Towns also report their parent district. Order of first mention.
 */
export function detectPlaces(...texts: string[]): string[] {
  const toks = tokens(foldTr(texts.join(" . ")));
  const found: string[] = [];
  const add = (id: string) => {
    if (!found.includes(id)) found.push(id);
  };
  toks.forEach((t) => {
    for (const p of PLACES) {
      if (p.names.some((n) => t === n || (t.startsWith(n) && t.length - n.length <= 5 && n.length >= 5))) {
        add(p.id);
        if (p.parent !== p.id) add(p.parent);
      }
    }
  });
  return found;
}

// ---- sensitive / sponsored heuristics (CONTENT-POLICY §6: high recall, errs toward flagging) ----
const SENSITIVE: Array<{ cls: string; words: string[] }> = [
  { cls: "self-harm", words: ["intihar", "kendini asti", "kendine zarar", "suicide"] },
  {
    cls: "sexual",
    words: ["tecavuz", "cinsel saldiri", "cinsel istismar", "taciz", "rape", "sexual assault"],
  },
  { cls: "minor", words: ["kucuk yasta", "cocuk istismar", "18 yasindan kucuk"] },
  {
    cls: "obituary",
    words: ["vefat etti", "hayatini kaybetti", "cenaze", "taziye", "obituary", "passed away"],
  },
  {
    cls: "graphic",
    words: ["cesedi", "ceset", "kanlar icinde", "vahset", "infaz", "dismembered", "graphic"],
  },
  {
    cls: "crime-private",
    words: [
      "tutuklandi",
      "gozaltina alindi",
      "bicaklandi",
      "silahla yaralandi",
      "cinayet",
      "murder",
      "stabbed",
    ],
  },
  { cls: "disaster", words: ["deprem", "yangin", "sel felaketi", "earthquake", "wildfire", "flood"] },
  { cls: "health", words: ["salgin", "virus", "outbreak", "epidemic"] },
  { cls: "election", words: ["secim", "oy sayimi", "aday", "election", "referandum"] },
];

/** First matching sensitive class or null. Conservative flagging only; moderation decides. */
export function detectSensitive(title: string, excerpt = ""): string | null {
  const f = foldTr(`${title} . ${excerpt}`);
  const toks = tokens(f);
  for (const { cls, words } of SENSITIVE) {
    for (const w0 of words) {
      const w = foldTr(w0);
      if (w.includes(" ") ? f.includes(w) : toks.some((t) => t === w || (w.length >= 6 && t.startsWith(w))))
        return cls;
    }
  }
  return null;
}

const SPONSORED_RE =
  /(?:\b(?:sponsorlu|sponsored|advertorial|reklam|pr haberi|tanitim|ozel icerik|isbirligiyle|paid post|paid partnership)\b)|^\s*\[?(?:reklam|ilan|advertorial)\]?\s*[:-]/;
const SPAM_RE = /\b(?:casino|bahis|bonus veren|deneme bonusu|slot oyunlari|canli bahis|betting|poker oyna)\b/;

/** Advertorial heuristic (flag only). */
export function looksSponsored(title: string, categories: string[] = []): boolean {
  return SPONSORED_RE.test(foldTr(title)) || categories.some((c) => SPONSORED_RE.test(foldTr(c)));
}
/** Gambling/adult promotion is never ingested (CONTENT-POLICY §6). */
export function looksLikeSpam(title: string, excerpt = ""): boolean {
  return SPAM_RE.test(foldTr(`${title} ${excerpt}`));
}
