import { foldTr } from "@ada/shared";

/**
 * Language-neutral event classes found in a headline (+ lead). Two reports of the same event share a class in any
 * language ("passes away" / "hayatini kaybetti"); two articles about the same people but a different kind of news
 * ("Buffett dies" vs "Buffett's investing tips") do not. Used (a) as a model feature and (b) as the gate for
 * cross-language merging, where words give no other overlap.
 */
const CLASSES: [string, RegExp][] = [
  [
    "death",
    /hayatini kaybet|yasamini yitir|vefat|\bolu(m|du|r)\b|ole yol|cenaze|\bdies\b|\bdied\b|\bdeath\b|\bdead\b|passes away|passed away|\bkilled\b|killing/,
  ],
  ["arrest", /gozalti|tutukla|tutuklan|yakalan|\barrest|detain|custody|taken into/],
  [
    "court",
    /\bidam|infaz|execution|mahkeme|hakim\b|dava\b|karar verdi|beraat|\bcezasi|\bsentence|verdict|\bjudge|court|\bruling/,
  ],
  ["quake", /deprem|artci|earthquake|aftershock|\bquake/],
  ["fire", /yangin|\bfire\b|blaze|wildfire|torch|arson|ates(e)? ver/],
  ["flood", /sel\b|su baskin|taskin|flood|heavy rain|sagana?k/],
  ["snow", /\bkar\b|kar yagis|snow|blizzard|buzlan/],
  ["election", /secim|oy say|aday|\belection|\bvote\b|ballot|referandum/],
  ["resign", /istifa|resign|steps down|step down/],
  ["appoint", /atand|atama|appointed|named as|nominat|gorevlendir/],
  [
    "talks",
    /goru(s|st)|gorusme|telefon|talks?\b|phone call|speaks with|spoke with|meets?\b|met with|summit|zirve|toplanti|kabul etti/,
  ],
  ["visit", /ziyaret|visit/],
  ["sanction", /yaptirim|sanction|ambargo|embargo/],
  [
    "attack",
    /saldiri|sald[ia]r|attack|strike[sd]?\b|bomb|missile|fuze|drone|raid\b|baskin duzenle|\bvurdu|\bvuruldu|\bvurul|hedef al/,
  ],
  [
    "crash",
    /\bkaza(?!n)|carpis|crash|collision|devril|alabora|karaya otur|ran aground|capsiz|dustu|dusen|dusuruld/,
  ],
  [
    "hearing",
    /ifade ver|ifadesi|sorgula|testi|hearing|grill|questioned|face questions|kongre|senate|congress/,
  ],
  [
    "match",
    /\bmac\b|macin|mağlup|yendi|yenerek|berabere|tur atla|\bbeat\b|defeat|\bdraw\b|score[sd]?\b|\bwins?\b|\bwon\b/,
  ],
  [
    "markets",
    /borsa|piyasa|dolar|\baltin|enflasyon|faiz|stocks?\b|shares\b|inflation|interest rate|markets?\b/,
  ],
  ["launch", /piyasaya|yayinlandi|tanitil|launch|unveil|release[ds]?\b|announce[ds]?\b|aciklandi/],
  ["strike", /grev|eylem|protesto|strike action|protest|walkout|yuruyus/],
  ["transfer", /transfer|signs?\b|imzaladi|sozlesme/],
  ["warning", /uyari|warn|alarm|sari kod|kirmizi kod/],
  ["ban", /yasak|ban(s|ned)?\b|engel|banned/],
  ["tribute", /anma|tribute|mourn|condolence|taziye|pay tribute/],
];

export function eventClasses(title: string, excerpt = ""): Set<string> {
  const text = foldTr(`${title}. ${excerpt.slice(0, 160)}`);
  const out = new Set<string>();
  for (const [id, re] of CLASSES) if (re.test(text)) out.add(id);
  return out;
}

/** Classes that identify a specific KIND of event (the rest — launch, markets, match ... — are too common to gate on). */
export const SPECIFIC_CLASSES = new Set([
  "death",
  "arrest",
  "court",
  "quake",
  "fire",
  "resign",
  "appoint",
  "talks",
  "hearing",
  "sanction",
  "crash",
  "attack",
]);

/**
 * Recurring-format ("series") headlines: the same template is published daily or per province / team / sign, so two
 * of them share almost every word and still describe different things. Two articles of the same series only merge
 * when the variable slot (province, match, sign, date) matches too.
 */
const SERIES: [string, RegExp][] = [
  ["school-closure", /okullar? (tatil|yok)|egitime (ara|kar)|kar tatili/],
  ["horoscope", /burc(u)? yorum|gunluk burc|haftalik burc|burclar/],
  [
    "live-match",
    /canli (izle|yayin)|hangi kanalda|saat kacta|sifresiz|nereden izlen|maci ne zaman|mac programi|bugun hangi maclar|gunun maclari/,
  ],
  [
    "market-open",
    /nasil basladi|guene nasil|haftaya (yukselis|dusus|nasil)|haftaya .{0,40}basladi|(borsa|bist|endeks).{0,30}\bbasladi|piyasalarda gun(un)? ozeti|kapanista/,
  ],
  ["front-pages", /gazete mansetleri|mansetler|gazete(ler)? ne yazdi/],
  ["lottery", /sans topu|sayisal loto|super loto|on numara|milli piyango|cekilis sonuc/],
  ["rating", /reyting sonuc/],
  ["tv-guide", /fragman|bolum izle|yeni bolum|dizisi konusu|dizisi ne zaman/],
  ["traffic-density", /trafik (yogunlugu|yuzde)|yogunluk yuzde|trafik yogunlugu/],
  ["weather-daily", /hava durumu|hava nasil olacak|meteoroloji uyar|(sari|turuncu|kirmizi) kod/],
  ["prayer-duty", /namaz vakit|nobetci eczane|imsakiye/],
  ["deals", /\bdeals?\b|best .* of 20\d\d|discount|prime day|black friday|cyber monday/],
  [
    "fx-gold",
    /(dolar|euro|sterlin|gram altin|ceyrek altin|altin)(\/tl)? (kac|ne kadar|kuru|fiyat|guene|haftaya|serbest)|(dolar|euro|sterlin)(\/tl)? (yukseldi|dustu|rekor|güne|gune)|doviz kur|altin fiyat|exchange rate|canli doviz|canli altin/,
  ],
];

/**
 * Market-session reports ("Borsa günü yükselişle tamamladı", "Altın güne nasıl başladı?", "BIST 100 ... puandan başladı",
 * "Piyasalarda gün sonu", "Dolar 51,05 TL'den işlem görüyor"): each trading session / day is its own item, whoever
 * publishes it. `open` / `close` / `mid` name the slot of the session, `quote` is a plain price line. Two market reports
 * of different slots, or more than `MARKET_SESSION_H` hours apart, are never one report (the day-end price item of day 1
 * must not be folded into the story of day 2).
 */
export type MarketSlot = "open" | "close" | "mid" | "quote";
export const MARKET_SESSION_H = 8;
const MARKET_WORD =
  /\b(borsa\w*|bist|endeks\w*|dolar\w*|euro|sterlin|altin|doviz\w*|piyasa\w*|kur|kurlari|wall street|nasdaq|dow jones|gold|bitcoin)\b/;
export const hasMarketWord = (title: string) => MARKET_WORD.test(foldTr(title));
export function marketSlot(title: string): MarketSlot | null {
  const t = foldTr(title);
  if (!MARKET_WORD.test(t)) return null;
  if (
    /(gunu|haftayi|seansi|seansini|gun sonu|gunun son)( .{0,40})? (tamamladi|kapatti|bitirdi|kapanisi|tamamlad)|gun sonu|kapanista|kapanis (fiyat|seviye)|(tamamladi|kapatti|kapandi)\b/.test(
      t,
    )
  )
    return "close";
  if (/(gunun|seansin) (ilk|ikinci) yarisi|ogle (arasi|saatlerinde)|ogleden sonra|seans ortasi/.test(t))
    return "mid";
  if (
    /(gune|guene|haftaya|yeni haftaya|seansa|acilista)( .{0,40})? (basladi|nasil basladi|baslad)|nasil basladi|puandan basladi|acilis(inda| seviye)|guen(e)? basla/.test(
      t,
    )
  )
    return "open";
  if (
    /(tl|puan|dolar|euro)['’]?(den|dan|ten|tan)? (islem goruyor|islem gordu)|islem goruyor|ne kadar oldu|kac tl|guncel (alis|fiyat|doviz)|alis ve satis|gunun ozeti|doviz kurlari|altin fiyatlari|piyasalarda/.test(
      t,
    )
  )
    return "quote";
  return null;
}

/** Which draw a lottery headline is about: the games share every word but "çılgın", "şans", "süper" ... and are separate draws. */
export function lotteryGame(title: string): string | null {
  const t = foldTr(title);
  if (/cilgin sayisal/.test(t)) return "cilgin-sayisal";
  if (/sayisal loto/.test(t)) return "sayisal";
  if (/sans topu/.test(t)) return "sans";
  if (/super loto/.test(t)) return "super";
  if (/on numara/.test(t)) return "on-numara";
  if (/milli piyango/.test(t)) return "piyango";
  return null;
}

export function seriesOf(title: string): string | null {
  const t = foldTr(title);
  for (const [id, re] of SERIES) if (re.test(t)) return id;
  return null;
}

const MONTHS =
  "ocak subat mart nisan mayis haziran temmuz agustos eylul ekim kasim aralik january february april may june july august september october november december".split(
    " ",
  );
const DATE_RE = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join("|")})(?:\\s+(?:19|20)\\d\\d)?`,
  "g",
);
const DATE_EN_RE = new RegExp(
  `\\b(${MONTHS.join("|")})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(?:19|20)\\d\\d)?`,
  "g",
);

/** Explicit calendar dates in a headline as "d month" keys, plus the text with them removed. */
export function datesOf(title: string): { dates: Set<string>; rest: string } {
  const f = foldTr(title);
  const dates = new Set<string>();
  const rest = f
    .replace(DATE_RE, (_m, d: string, mo: string) => {
      dates.add(`${Number(d)} ${mo}`);
      return " ";
    })
    .replace(DATE_EN_RE, (_m, mo: string, d: string) => {
      dates.add(`${Number(d)} ${mo}`);
      return " ";
    });
  return { dates, rest };
}

/** People / casualty units that follow a count in a headline ("2 ölü", "3 yaralı", "5 kişi", "4 tutuklama"). */
const UNITS =
  /(\d+)\s+(olu|yarali|yaralandi|kisi|kisilik|kayip|tutuklu|tutuklama|tutuklandi|gozalti|gozaltina|sanik|hasta|vaka|can|killed|dead|injured|wounded|people|arrested|missing)\b/g;
const UNIT_CANON: Record<string, string> = {
  olu: "dead",
  killed: "dead",
  dead: "dead",
  can: "dead",
  yarali: "hurt",
  yaralandi: "hurt",
  injured: "hurt",
  wounded: "hurt",
  kisi: "people",
  kisilik: "people",
  people: "people",
  tutuklu: "arrest",
  tutuklama: "arrest",
  tutuklandi: "arrest",
  arrested: "arrest",
  gozalti: "detain",
  gozaltina: "detain",
  kayip: "missing",
  missing: "missing",
  sanik: "defendant",
  hasta: "patient",
  vaka: "case",
};

/** unit -> counts of that unit in a headline: {"dead": {"2"}, "hurt": {"3"}} */
export function countFactsOf(title: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of foldTr(title).matchAll(UNITS)) {
    const unit = UNIT_CANON[m[2] as string] ?? (m[2] as string);
    const set = out.get(unit) ?? new Set<string>();
    set.add(m[1] as string);
    out.set(unit, set);
  }
  return out;
}

/** Two headlines state different kinds of counts and share neither a unit nor a number ("2 ölü" vs "3 yaralı"). */
export function countUnitConflict(a: Map<string, Set<string>>, b: Map<string, Set<string>>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  // one operation reports a funnel of people (8 kişi gözaltı -> 3 tutuklama): not different facts
  const FUNNEL = new Set(["people", "detain", "arrest", "defendant"]);
  if ([...a.keys(), ...b.keys()].every((u) => FUNNEL.has(u))) return false;
  for (const [u, nums] of a) {
    const o = b.get(u);
    if (o) return false; // a shared unit: the figures are an update of one fact, not a different fact
    for (const n of nums) for (const on of b.values()) if (on.has(n)) return false;
  }
  return true;
}
