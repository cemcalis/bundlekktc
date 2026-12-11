import { DISTRICTS, foldTr } from "@ada/shared";

/** Folded Turkish + English stopwords (generic function words and news boilerplate). */
const STOPWORDS = new Set(
  `ve veya ile ama fakat ancak icin gibi daha cok en bir iki bu su o bunu bunun sunu onu bunlar sunlar onlar da de ki mi mu
  ne nasil neden hangi olarak olan oldu olduklari oldugu olacak olabilir var yok her tum bazi diger sonra once
  kadar ise ya hem yeni son ilk yer yaptigi yapti yapildi yapilacak edildi edilen etti ediyor icinde uzerinde
  haber haberi haberler gundem flash dakika video foto galeri izle oku detaylar acikladi aciklama belli
  the an and or of to in on at for with by from is are was were be been as that this it its after before over
  says said new news report reports amid into about up out more than`.split(/\s+/),
);

export const isStop = (folded: string) => STOPWORDS.has(folded);

export const SUFFIX_APOS = /['’‘`´ʼ].*$/u;

/** Light prefix stemming: Turkish is agglutinative, so words of 6+ chars are cut to a 5-char prefix. */
export function stem(tok: string): string {
  if (/^\d/.test(tok)) return tok;
  return tok.length >= 6 ? tok.slice(0, 5) : tok;
}

/** English inflection strip (plural, past, gerund) before the prefix cut: "names"/"named"/"naming" -> "name". */
export function stemEn(tok: string): string {
  if (/^\d/.test(tok) || tok.length < 5) return tok;
  const base = tok.replace(/(?:ing|ed|es|s)$/, "");
  return stem(base.length >= 4 ? base : tok);
}

/** Folded, stopword-free, stemmed tokens of a text. Apostrophe suffixes ("Girne'de") are dropped. */
export function tokenize(text: string, lang = "tr"): string[] {
  const st = lang === "en" ? stemEn : stem;
  const out: string[] = [];
  for (const raw of text.split(/\s+/)) {
    if (!raw) continue;
    const folded = foldTr(raw.replace(SUFFIX_APOS, ""));
    for (const part of folded.match(/[a-z0-9]+/g) ?? []) {
      if (part.length < 2 && !/\d/.test(part)) continue;
      if (STOPWORDS.has(part)) continue;
      out.push(st(part));
    }
  }
  return out;
}

/** Numbers: 2+ digit numbers anywhere, single digits only when followed by a word ("3 kisi"). */
export function numbersOf(text: string): Set<string> {
  const set = new Set<string>();
  const t = text.replace(/(\d)[.](\d{3})(?!\d)/g, "$1$2");
  for (const m of t.matchAll(/\d{2,}(?:,\d+)?/g)) set.add(m[0]);
  for (const m of t.matchAll(/(?:^|\s)(\d)(?=\s+\p{L})/gu)) if (m[1]) set.add(m[1]);
  return set;
}

interface PlaceDef {
  id: string;
  /** folded name prefixes */
  stems: string[];
}

/** Folded names of the 81 Turkish provinces (word-prefix match: "Bursa'da", "Bursali"). */
const TR_PROVINCES =
  "adana adiyaman afyonkarahisar afyon agri aksaray amasya ankara antalya ardahan artvin aydin balikesir bartin batman bayburt bilecik bingol bitlis bolu burdur bursa canakkale cankiri corum denizli diyarbakir duzce edirne elazig erzincan erzurum eskisehir gaziantep giresun gumushane hakkari hatay igdir isparta istanbul izmir kahramanmaras karabuk karaman kars kastamonu kayseri kilis kirikkale kirklareli kirsehir kocaeli konya kutahya malatya manisa mardin mersin mugla mus nevsehir nigde ordu osmaniye rize sakarya samsun sanliurfa siirt sinop sirnak sivas tekirdag tokat trabzon tunceli usak van yalova yozgat zonguldak".split(
    " ",
  );

const PLACE_DEFS: PlaceDef[] = [
  ...DISTRICTS.map((d) => ({ id: d.id, stems: [foldTr(d.tr), foldTr(d.en)] })),
  { id: "gazimagusa", stems: ["magusa", "gazimagusa", "famagusta"] },
  ...TR_PROVINCES.map((n) => ({ id: `tr-${n}`, stems: [n] })),
  { id: "w-gazze", stems: ["gazze", "gaza"] },
  { id: "w-kudus", stems: ["kudus", "jerusalem"] },
  { id: "w-batisseria", stems: ["bati seria", "west bank"] },
  { id: "w-lubnan", stems: ["lubnan", "lebanon"] },
  { id: "w-iran", stems: ["iran "] },
  { id: "w-suriye", stems: ["suriye", "syria"] },
  { id: "w-ukrayna", stems: ["ukrayna", "ukraine"] },
  { id: "w-rum", stems: ["guney kibris", "limasol", "limassol", "larnaka", "larnaca", "baf ", "paphos"] },
];

/** Province names that are also common words: only count when written capitalised (and as the whole word). */
const AMBIGUOUS_PLACES = new Set(["ordu", "mus", "van", "kars", "agri", "tokat", "bolu", "hatay"]);

/** Single-word stems (prefix match on a word) and multi-word / whole-word stems ("iran ", "bati seria"), indexed once. */
const SINGLE = new Map<string, string[]>();
const MULTI: { stem: string; id: string }[] = [];
for (const p of PLACE_DEFS)
  for (const s of p.stems) {
    if (s.includes(" ")) MULTI.push({ stem: s, id: p.id });
    else SINGLE.set(s, [...(SINGLE.get(s) ?? []), p.id]);
  }
const SINGLE_LENS = [...new Set([...SINGLE.keys()].map((k) => k.length))].sort((a, b) => a - b);
const isAmbiguousId = (id: string) => id.startsWith("tr-") && AMBIGUOUS_PLACES.has(id.slice(3));

/** Place ids mentioned in a text (folded word-prefix match, so "Girne'de"/"Girneli" hit). */
export function placesOf(text: string): Set<string> {
  const f = ` ${foldTr(text).replace(/[^a-z0-9]+/g, " ")} `;
  const found = new Set<string>();
  for (const w of f.split(" ")) {
    if (w.length < 2) continue;
    for (const len of SINGLE_LENS) {
      if (len > w.length) break;
      const ids = SINGLE.get(w.slice(0, len));
      if (ids) for (const id of ids) if (!isAmbiguousId(id)) found.add(id);
    }
  }
  for (const m of MULTI) if (!isAmbiguousId(m.id) && f.includes(` ${m.stem}`)) found.add(m.id);
  // ambiguous province names count only when written capitalised, as a whole word
  for (const w of text.split(/[^\p{L}]+/u)) {
    if (w.length < 2 || w.length > 6) continue;
    const first = w[0] as string;
    if (first !== first.toLocaleUpperCase("tr-TR") || w === w.toLocaleUpperCase("tr-TR")) continue;
    const fw = foldTr(w);
    if (AMBIGUOUS_PLACES.has(fw)) found.add(`tr-${fw}`);
  }
  return found;
}

/** District ids (constants) among a place set, for stories.districts. */
export function districtsOf(places: Iterable<string>): string[] {
  const ids = new Set(DISTRICTS.map((d) => d.id));
  return [...new Set([...places].filter((p) => ids.has(p)))];
}

/**
 * Capitalized-word entities of the ORIGINAL (cased) title: words after the first that start with an
 * uppercase letter; folded+stemmed so inflections align ("Ahmet'in" -> "ahmet").
 */
export function entitiesOf(title: string): Set<string> {
  const set = new Set<string>();
  title.split(/\s+/).forEach((w, i) => {
    if (i === 0) return;
    const base = w.replace(SUFFIX_APOS, "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (base.length < 3) return;
    const first = base[0] as string;
    if (first === first.toLocaleUpperCase("tr-TR") && first !== first.toLocaleLowerCase("tr-TR")) {
      const t = stem(foldTr(base));
      if (!STOPWORDS.has(t)) set.add(t);
    }
  });
  return set;
}
