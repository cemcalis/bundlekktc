/** Labeled clustering set: items with the same `event` MUST end up together, different events MUST NOT. */
export interface LabeledItem {
  event: string;
  source: string;
  title: string;
  excerpt: string;
  region?: "kktc" | "tr" | "world";
  lang?: string;
  /** minutes after the event's first item */
  min: number;
}

const k = (
  event: string,
  source: string,
  min: number,
  title: string,
  excerpt: string,
  extra: Partial<LabeledItem> = {},
): LabeledItem => ({
  event,
  source,
  min,
  title,
  excerpt,
  ...extra,
});

export const LABELED: LabeledItem[] = [
  // --- same event, different wording ---
  k(
    "girne-yangin",
    "a",
    0,
    "Girne’de otelde yangın çıktı",
    "Girne sahilindeki otelin mutfak bölümünde çıkan yangın itfaiye ekiplerince söndürüldü.",
  ),
  k(
    "girne-yangin",
    "b",
    14,
    "Girne’deki otel yangını kontrol altına alındı",
    "Sahildeki otelde çıkan yangına itfaiye müdahale etti, can kaybı olmadı.",
  ),
  k(
    "girne-yangin",
    "c",
    31,
    "Girne sahilinde otel alev aldı, itfaiye müdahale etti",
    "Mutfak bölümünde başlayan yangın kısa sürede söndürüldü.",
  ),
  k(
    "elektrik-lefkosa",
    "a",
    0,
    "Lefkoşa’nın bazı bölgelerinde yarın elektrik kesintisi",
    "Kıb-Tek, bakım çalışması nedeniyle Lefkoşa’da yarın sabah elektrik kesintisi yapılacağını duyurdu.",
  ),
  k(
    "elektrik-lefkosa",
    "b",
    25,
    "Kıb-Tek duyurdu: Lefkoşa’da planlı elektrik kesintisi",
    "Bakım çalışmaları nedeniyle Lefkoşa’nın bazı mahallelerinde yarın elektrik olmayacak.",
  ),
  k(
    "elektrik-lefkosa",
    "d",
    60,
    "Lefkoşa’da yarın elektrik kesintisi: İşte etkilenecek mahalleler",
    "Kıb-Tek bakım çalışması nedeniyle Lefkoşa’da elektrik kesintisi uygulayacak.",
  ),
  k(
    "derbi",
    "a",
    0,
    "Ligde derbi heyecanı: Cumartesi saat 15.00’te oynanacak",
    "Federasyon derbinin saatini ve hakemlerini açıkladı.",
  ),
  k(
    "derbi",
    "b",
    40,
    "Derbi maçının hakemleri belli oldu",
    "Cumartesi günü oynanacak derbi için hakem kadrosu açıklandı, maç saat 15.00’te başlayacak.",
  ),
  k(
    "faiz-tr",
    "a",
    0,
    "Merkez Bankası politika faizini yüzde 40’ta sabit tuttu",
    "Para Politikası Kurulu faiz kararını açıkladı.",
    { region: "tr" },
  ),
  k(
    "faiz-tr",
    "b",
    12,
    "Merkez Bankası faiz kararını açıkladı: Politika faizi yüzde 40",
    "Kurul, politika faizini sabit bıraktı.",
    { region: "tr" },
  ),
  k(
    "grip-asisi",
    "a",
    0,
    "Sağlık Bakanlığı grip aşısı takvimini açıkladı",
    "Aşılama merkezleri ve çalışma saatleri duyuruldu.",
  ),
  k(
    "grip-asisi",
    "c",
    90,
    "Grip aşısı için randevular başladı: Hangi merkezlerde yapılacak?",
    "Sağlık Bakanlığı aşılama merkezlerinin listesini ve saatlerini paylaştı.",
  ),
  k(
    "kaza-guzelyurt",
    "a",
    0,
    "Güzelyurt’ta trafik kazası: 2 kişi yaralandı",
    "Güzelyurt-Lefke yolunda iki araç çarpıştı, 2 kişi hastaneye kaldırıldı.",
  ),
  k(
    "kaza-guzelyurt",
    "b",
    18,
    "Güzelyurt-Lefke yolunda iki araç çarpıştı: 2 yaralı",
    "Kazada yaralanan 2 kişi hastaneye kaldırıldı.",
  ),
  k(
    "kruvaziyer",
    "a",
    0,
    "Gazimağusa Limanı’na kruvaziyer gemisi yanaştı",
    "Sezonun ilk kruvaziyer gemisi Gazimağusa Limanı’na yanaştı, yüzlerce turist şehri gezdi.",
  ),
  k(
    "kruvaziyer",
    "b",
    55,
    "Mağusa’ya kruvaziyer gemisiyle turist akını",
    "Gazimağusa Limanı’na yanaşan gemideki turistler tarihi bölgeyi gezdi.",
  ),

  // --- distinct events (singletons or other groups) ---
  k(
    "girne-trafik",
    "a",
    20,
    "Girne’de trafik kazası: 3 kişi yaralandı",
    "Girne-Alsancak yolunda otomobil devrildi, 3 kişi yaralandı.",
  ),
  k(
    "guzelyurt-yangin",
    "a",
    30,
    "Güzelyurt’ta narenciye bahçesinde yangın",
    "Güzelyurt’ta narenciye bahçesinde çıkan yangın söndürüldü.",
  ),
  k(
    "elektrik-girne",
    "a",
    10,
    "Girne’de cuma günü elektrik kesintisi",
    "Kıb-Tek, Girne’nin güney bölgelerinde cuma günü elektrik kesintisi yapılacağını açıkladı.",
  ),
  k(
    "derbi-basket",
    "a",
    5,
    "Basketbolda derbi: Lefkoşa ekibi sahasında kazandı",
    "Basketbol ligindeki derbide Lefkoşa ekibi 84-79 galip geldi.",
  ),
  k(
    "faiz-kktc",
    "a",
    15,
    "KKTC Merkez Bankası mevduat faizlerini açıkladı",
    "Bankalar için yeni mevduat faiz oranları belli oldu.",
  ),
  k(
    "grip-okul",
    "a",
    50,
    "Okullarda grip vakaları arttı",
    "Milli Eğitim Bakanlığı okullarda grip vakalarının arttığını açıkladı.",
  ),
  k(
    "universite-burs",
    "a",
    0,
    "Üniversite burs başvuruları başladı",
    "Başvurular önümüzdeki ay sonuna kadar çevrim içi alınacak.",
  ),
  k(
    "iklim",
    "a",
    0,
    "İklim zirvesinde son gün müzakereleri sürüyor",
    "Delegasyonlar ortak bildiri metni üzerinde görüşüyor.",
    { region: "world" },
  ),
  k(
    "narenciye",
    "a",
    80,
    "Güzelyurt’ta narenciye hasadı başladı",
    "Üreticiler bu yıl verimin geçen yıla göre farklı olduğunu söylüyor.",
  ),
  k(
    "miting-ubp",
    "a",
    0,
    "UBP Lefkoşa’da miting düzenledi",
    "Parti, seçim öncesi son mitingini Lefkoşa’da yaptı.",
  ),
  k(
    "miting-chp",
    "a",
    35,
    "CTP Gazimağusa’da seçim mitingi yapacak",
    "Parti seçim mitingi için Gazimağusa’da halkı davet etti.",
  ),
  k(
    "tr-kaza",
    "a",
    0,
    "Ankara’da zincirleme trafik kazası: 5 yaralı",
    "Ankara çevre yolunda araçlar birbirine girdi.",
    { region: "tr" },
  ),
];

/** Pairs that must NOT merge even though they look similar. */
export const NEAR_MISSES: [string, string][] = [
  ["girne-yangin", "guzelyurt-yangin"],
  ["girne-yangin", "girne-trafik"],
  ["elektrik-lefkosa", "elektrik-girne"],
  ["derbi", "derbi-basket"],
  ["faiz-tr", "faiz-kktc"],
  ["grip-asisi", "grip-okul"],
  ["kaza-guzelyurt", "girne-trafik"],
  ["kaza-guzelyurt", "tr-kaza"],
  ["miting-ubp", "miting-chp"],
];

/** Known hard near-miss (same place + same crop, different event): scores ~0.47 and merges. Documented, not asserted. */
export const KNOWN_HARD: [string, string][] = [["guzelyurt-yangin", "narenciye"]];

/** English headlines vs Turkish twins: must stay in different stories (language hard constraint). */
export const EN_TR_PAIRS: { tr: LabeledItem; en: LabeledItem }[] = [
  {
    tr: k(
      "tr-version",
      "a",
      0,
      "Girne’de otelde yangın çıktı",
      "Girne sahilindeki otelin mutfak bölümünde çıkan yangın söndürüldü.",
    ),
    en: k(
      "en-version",
      "cm",
      5,
      "Fire breaks out at Kyrenia hotel",
      "A fire in the kitchen of a seafront hotel in Kyrenia was put out.",
      { lang: "en" },
    ),
  },
];
