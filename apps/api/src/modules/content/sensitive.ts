import { foldTr, type SensitiveClass } from "@ada/shared";
import { isElectionPolitical } from "./election";

/**
 * Turkish + English sensitive-topic lexicon (CONTENT-POLICY section 6). High recall, errs toward
 * "sensitive". Matching runs on foldTr() text; a leading space in a stem means "word start".
 * Output is the highest-priority class: graphic > sexual > minor > self-harm > obituary >
 * crime-private > crime-public > health > security > disaster > election > identity.
 */
interface Rule {
  cls: SensitiveClass;
  any: string[];
  /** when present at least one of these must also match (combination rules) */
  and?: string[];
}

const MINOR = [
  " cocuk",
  " kucuk",
  " bebek",
  " genc kiz",
  " ogrenci",
  " resit olmayan",
  " yasinda",
  " minor",
  " child",
  " teen",
  " boy ",
  " girl ",
];
const CRIME_WORDS = [
  " istismar",
  " tecavuz",
  " kacirildi",
  " gozalti",
  " tutuklan",
  " saldiri",
  " darp",
  " bicak",
  " olduruldu",
  " cinayet",
  " abduct",
  " assault",
  " arrested",
  " kidnap",
];
const PUBLIC_ROLE = [
  " bakan",
  " milletvekili",
  " belediye baskan",
  " basbakan",
  " cumhurbaskan",
  " muhtar",
  " kaymakam",
  " mudur",
  " minister",
  " mayor",
  " mp ",
];
const CORRUPTION = [
  " yolsuzluk",
  " rusvet",
  " usulsuzluk",
  " zimmet",
  " kara para",
  " hortum",
  " corruption",
  " bribery",
  " embezzle",
  " irtikap",
];

const RULES: Rule[] = [
  {
    cls: "graphic",
    any: [
      " kanli",
      " vahset",
      " infaz",
      " cesedi",
      " cesed",
      " parcalanmis",
      " kafasi kesil",
      " yanarak",
      " iskence",
      " gore ",
      " graphic",
      " beheaded",
      " mutilated",
      " massacre",
      " katliam",
      " dehşet",
      " dehset",
      " ceset",
    ],
  },
  {
    cls: "sexual",
    any: [
      " cinsel",
      " tecavuz",
      " taciz",
      " mustehcen",
      " pornograf",
      " sexual",
      " rape",
      " molest",
      " seks ",
      " fuhus",
      " escort",
    ],
  },
  { cls: "minor", any: MINOR, and: CRIME_WORDS },
  {
    cls: "self-harm",
    any: [
      " intihar",
      " kendini asti",
      " kendine zarar",
      " canina kiymak",
      " intihara",
      " suicide",
      " self-harm",
      " self harm",
      " kendini oldur",
    ],
  },
  {
    cls: "obituary",
    any: [
      " vefat",
      " hayatini kaybet",
      " yasamini yitir",
      " son yolculuguna",
      " cenaze",
      " taziye",
      " aramizdan ayril",
      " olum haberi",
      " ahirete",
      " rahmetli",
      " passed away",
      " obituary",
      " funeral",
      " condolence",
    ],
  },
  {
    cls: "crime-public",
    any: PUBLIC_ROLE,
    and: [...CRIME_WORDS, " hirsiz", " soygun", " dolandirici", " uyusturucu"],
  },
  {
    cls: "crime-public",
    any: CORRUPTION,
  },
  {
    cls: "crime-private",
    any: [
      " cinayet",
      " hirsiz",
      " soygun",
      " gozalti",
      " tutuklan",
      " tutuklama",
      " uyusturucu",
      " darp",
      " bicakla",
      " silahli saldiri",
      " dolandirici",
      " kacakcilik",
      " yaralama",
      " yankesici",
      " murder",
      " robbery",
      " theft",
      " arrested",
      " stabbed",
      " fraud",
      " drug ",
    ],
  },
  {
    cls: "health",
    any: [
      " salgin",
      " virus",
      " enfeksiyon",
      " hastalik",
      " ilac ",
      " ilaclar",
      " tedavi",
      " asi ",
      " kanser",
      " covid",
      " grip ",
      " zehirlen",
      " epidemic",
      " outbreak",
      " vaccine",
      " cancer",
      " medicine",
      " poisoning",
      " saglik bakanligi",
    ],
  },
  {
    cls: "security",
    any: [
      " askeri",
      " ordu ",
      " silahli kuvvet",
      " terör",
      " teror",
      " bomba",
      " patlama",
      " sinir ihlal",
      " guvenlik gucleri",
      " savas",
      " catisma",
      " saldiri",
      " military",
      " terror",
      " bomb",
      " explosion",
      " war ",
      " attack",
      " nato",
    ],
  },
  {
    cls: "disaster",
    any: [
      " deprem",
      " yangin",
      " sel ",
      " sel,",
      " seller",
      " firtina",
      " felaket",
      " afet",
      " toprak kaymasi",
      " su baskini",
      " kuraklik",
      " tsunami",
      " earthquake",
      " wildfire",
      " flood",
      " storm",
      " disaster",
      " hortum",
    ],
  },
  {
    cls: "identity",
    any: [
      " etnik",
      " mezhep",
      " irkci",
      " nefret soylemi",
      " ayrimcilik",
      " azinlik",
      " racist",
      " hate speech",
      " ethnic conflict",
      " sectarian",
    ],
  },
];

const has = (t: string, stems: string[]) => stems.some((s) => t.includes(s));

/** Highest-priority sensitive class of a headline + excerpt, or null. */
export function classifySensitive(title: string, excerpt = ""): SensitiveClass | null {
  const t = ` ${foldTr(`${title}. ${excerpt}`)} `;
  for (const r of RULES) {
    if (!has(t, r.any)) continue;
    if (r.and && !has(t, r.and)) continue;
    // crime-private upgrades to crime-public when a public office holder is the subject of a corruption claim
    return r.cls;
  }
  // public-figure crime: a crime word together with a public role
  if (has(t, PUBLIC_ROLE) && has(t, CRIME_WORDS)) return "crime-public";
  if (isElectionPolitical(title, excerpt)) return "election";
  return null;
}
