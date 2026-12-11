export const TOPIC_KINDS = ["place", "theme", "org", "person"] as const;
export type TopicKind = (typeof TOPIC_KINDS)[number];

export interface TopicSeed {
  slug: string;
  kind: TopicKind;
  tr: string;
  en: string;
  /** Matching hints, folded with foldTr at seed time. */
  aliases?: string[];
  /** District id (constants/districts) for `place` topics. */
  districtId?: string;
}

export const TOPIC_SEEDS: readonly TopicSeed[] = [
  // places = districts + notable towns (ids match districts.json)
  {
    slug: "lefkosa",
    kind: "place",
    tr: "Lefkoşa",
    en: "Nicosia",
    aliases: ["lefkosa", "nicosia"],
    districtId: "lefkosa",
  },
  {
    slug: "girne",
    kind: "place",
    tr: "Girne",
    en: "Kyrenia",
    aliases: ["girne", "kyrenia"],
    districtId: "girne",
  },
  {
    slug: "gazimagusa",
    kind: "place",
    tr: "Gazimağusa",
    en: "Famagusta",
    aliases: ["magusa", "gazimagusa", "famagusta"],
    districtId: "gazimagusa",
  },
  {
    slug: "guzelyurt",
    kind: "place",
    tr: "Güzelyurt",
    en: "Morphou",
    aliases: ["guzelyurt", "morphou"],
    districtId: "guzelyurt",
  },
  {
    slug: "iskele",
    kind: "place",
    tr: "İskele",
    en: "Trikomo",
    aliases: ["iskele", "trikomo"],
    districtId: "iskele",
  },
  {
    slug: "lefke",
    kind: "place",
    tr: "Lefke",
    en: "Lefka",
    aliases: ["lefke", "lefka"],
    districtId: "lefke",
  },
  { slug: "alsancak", kind: "place", tr: "Alsancak", en: "Karavas", districtId: "girne" },
  { slug: "lapta", kind: "place", tr: "Lapta", en: "Lapithos", districtId: "girne" },
  { slug: "degirmenlik", kind: "place", tr: "Değirmenlik", en: "Kythrea", districtId: "lefkosa" },
  { slug: "gecitkale", kind: "place", tr: "Geçitkale", en: "Lefkoniko", districtId: "gazimagusa" },
  { slug: "tatlisu", kind: "place", tr: "Tatlısu", en: "Akanthou", districtId: "iskele" },
  { slug: "dipkarpaz", kind: "place", tr: "Dipkarpaz", en: "Rizokarpaso", districtId: "iskele" },
  // themes
  {
    slug: "saglik",
    kind: "theme",
    tr: "Sağlık",
    en: "Health",
    aliases: ["hastane", "doktor", "saglik bakanligi"],
  },
  {
    slug: "egitim",
    kind: "theme",
    tr: "Eğitim",
    en: "Education",
    aliases: ["okul", "ogretmen", "milli egitim"],
  },
  { slug: "turizm", kind: "theme", tr: "Turizm", en: "Tourism", aliases: ["otel", "turist"] },
  { slug: "trafik", kind: "theme", tr: "Trafik", en: "Traffic", aliases: ["kaza", "trafik polisi"] },
  {
    slug: "asayis",
    kind: "theme",
    tr: "Asayiş",
    en: "Public order",
    aliases: ["polis", "tutuklandi", "gozalti"],
  },
  {
    slug: "belediye",
    kind: "theme",
    tr: "Belediye",
    en: "Municipality",
    aliases: ["belediye baskani", "belediyesi"],
  },
  {
    slug: "elektrik",
    kind: "theme",
    tr: "Elektrik",
    en: "Electricity",
    aliases: ["kibtek", "elektrik kesintisi"],
  },
  {
    slug: "secim",
    kind: "theme",
    tr: "Seçim",
    en: "Elections",
    aliases: ["secim", "oy", "sandik", "yuksek secim kurulu"],
  },
  {
    slug: "universite",
    kind: "theme",
    tr: "Üniversite",
    en: "Universities",
    aliases: ["universitesi", "ogrenci"],
  },
  { slug: "ulasim", kind: "theme", tr: "Ulaşım", en: "Transport", aliases: ["ercan", "feribot", "otobus"] },
  { slug: "tarim", kind: "theme", tr: "Tarım", en: "Agriculture", aliases: ["cifci", "hasat"] },
  { slug: "cevre", kind: "theme", tr: "Çevre", en: "Environment", aliases: ["cop", "su kesintisi", "iklim"] },
  {
    slug: "yapay-zeka",
    kind: "theme",
    tr: "Yapay Zekâ",
    en: "Artificial intelligence",
    aliases: ["yapay zeka", "ai"],
  },
  { slug: "borsa", kind: "theme", tr: "Borsa", en: "Stock market", aliases: ["bist", "hisse"] },
  { slug: "doviz", kind: "theme", tr: "Döviz", en: "Currency", aliases: ["dolar", "euro", "sterlin"] },
  { slug: "altin", kind: "theme", tr: "Altın", en: "Gold", aliases: ["gram altin", "ceyrek altin"] },
  { slug: "futbol", kind: "theme", tr: "Futbol", en: "Football", aliases: ["ktff", "super lig", "mac"] },
  { slug: "basketbol", kind: "theme", tr: "Basketbol", en: "Basketball", aliases: ["nba", "euroleague"] },
];
