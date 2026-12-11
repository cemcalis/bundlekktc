import { foldTr } from "@ada/shared";
import { foldedTokens, STOPWORDS, splitSentences } from "./text";

/**
 * Claim-level faithfulness (cheap, offline half). The output gates G5-G9 check that numbers, names and dates occur
 * in the sources; they cannot see what is CLAIMED about them (invented intent, a dropped qualifier, a wrong tense, a
 * statement credited to the wrong outlet). This module splits a generated text into atomic claims (sentences) and
 * checks every claim against the source items:
 *
 *  - drop-level problems are certain enough to remove the claim without asking a model (an intent/evaluation verb
 *    that the sources never use, a future verb when no source speaks of the future, a lost "şiddetli"/"en az",
 *    a statement attributed to an outlet whose items do not say it, ...);
 *  - check-level problems and risky verbs (intent, cause, decision, quantity) are routed to the entailment pass
 *    (`entail.ts`), a second small-model call with a yes/no question per claim.
 *
 * Measured on the hand-graded regression set (test/ai/fixtures/regression-set.json): see docs/LOCAL-AI.md section 7.
 */

export interface ClaimSource {
  sourceName: string;
  title: string;
  excerpt: string;
  privateText?: string | undefined;
}
export type ClaimField = "summary" | "why" | "keyPoint" | "synthesis" | "headline";

export interface ClaimProblem {
  kind: string;
  detail: string;
  /** drop: remove the claim; check: ask the entailment pass (kept when no model is available) */
  severity: "drop" | "check";
}
export interface ClaimVerdict {
  text: string;
  /** text without the attribution lead-in ("X'e göre, ...") */
  core: string;
  problems: ClaimProblem[];
  /** contains an intent / cause / decision / quantity verb: worth an entailment check even when cheap checks pass */
  risky: boolean;
}

// ------------------------------------------------------------------------------------------------ tokens
const GENERIC = new Set(
  (
    "bildir belirt acikla soyle ifade aktar duyur dedi ekled kaydet paylas yapil yapti yapma yapan edil edildi etti " +
    "etmek olan oldu olarak olmus olmak olacak kapsam ilgili iliski iliskin hakkind hakkinda uzerin uzerine sonra " +
    "once ayrica ancak bunun kendi tarafindan taraftan durum bilgi haber gelisme yer alan alin kisi sirasinda " +
    "konusunda konu gore haberi haberine haberlerine haberinde kaynak kaynaklar kaynaklarina gelen edinilen " +
    "ardindan sirada birlikte ise bile hem yine halen simdi bugun dun yarin ayni diger ilk son iki uc dort bes"
  ).split(" "),
);

const stem5 = (t: string): string => (t.length > 5 ? t.slice(0, 5) : t);

interface Corpus {
  /** folded tokens of all items */
  tokens: Set<string>;
  stems5: Set<string>;
  stems4: Set<string>;
  /** corpus text, folded, space-padded */
  text: string;
  sentences: { tokens: string[]; stems: Set<string>; raw: string; outlet: string }[];
  /** per outlet (folded name): stems of that outlet's items */
  byOutlet: Map<string, { stems: Set<string>; text: string; english: boolean }>;
  outletTokens: Set<string>;
  /** share of items written in English (their vocabulary never matches Turkish claims) */
  englishShare: number;
}

const EN_FUNCTION = new Set(
  "the of and to in is for on that with said was by at from has have will are be as it its after over their".split(
    " ",
  ),
);
function isEnglish(text: string): boolean {
  const t = foldedTokens(text);
  if (t.length < 6) return false;
  return t.filter((x) => EN_FUNCTION.has(x)).length / t.length >= 0.12;
}

function buildClaimCorpus(items: ClaimSource[]): Corpus {
  const tokens = new Set<string>();
  const stems5 = new Set<string>();
  const stems4 = new Set<string>();
  const sentences: Corpus["sentences"] = [];
  const byOutlet = new Map<string, { stems: Set<string>; text: string; english: boolean }>();
  let englishItems = 0;
  const outletTokens = new Set<string>();
  const texts: string[] = [];
  for (const it of items) {
    const outlet = foldedTokens(it.sourceName).join(" ");
    for (const t of foldedTokens(it.sourceName)) outletTokens.add(t);
    const body = `${it.title}. ${it.excerpt}. ${it.privateText ?? ""}`;
    texts.push(body);
    const eng = isEnglish(body);
    if (eng) englishItems++;
    const slot = byOutlet.get(outlet) ?? { stems: new Set<string>(), text: "", english: false };
    if (eng) slot.english = true;
    for (const t of foldedTokens(body)) {
      tokens.add(t);
      stems5.add(stem5(t));
      if (t.length >= 6) stems4.add(t.slice(0, 4));
      slot.stems.add(stem5(t));
    }
    slot.text += ` ${foldedTokens(body).join(" ")} `;
    byOutlet.set(outlet, slot);
    for (const s of [it.title, ...splitSentences(it.excerpt)]) {
      const toks = foldedTokens(s);
      if (toks.length >= 3) sentences.push({ tokens: toks, stems: new Set(toks.map(stem5)), raw: s, outlet });
    }
  }
  return {
    tokens,
    stems5,
    stems4,
    text: ` ${foldedTokens(texts.join(" ")).join(" ")} `,
    sentences,
    byOutlet,
    outletTokens,
    englishShare: items.length ? englishItems / items.length : 0,
  };
}

const known = (c: Corpus, t: string): boolean =>
  c.tokens.has(t) || c.stems5.has(stem5(t)) || (t.length >= 6 && c.stems4.has(t.slice(0, 4)));

/** True when some corpus token starts with the folded prefix. */
const corpusHasPrefix = (c: Corpus, prefix: string): boolean => {
  for (const t of c.tokens) if (t.startsWith(prefix)) return true;
  return false;
};

// ------------------------------------------------------------------------------------------------ claims
/** Attribution lead-in removed ("Haberler.com'a göre, ...", "Akşam ve X haberlerine göre: ..."). */
export function stripAttribution(text: string): string {
  // "Haberler.com'a göre", "Akşam ve Haberler.com haberlerine göre:", "Sözcü'ye göre,": a short lead-in ending in göre
  const m = /^(?:[^.!?:]|\.(?=[\p{L}\d]))+?\s+göre\s*[:,]?\s*/iu.exec(text);
  if (m && m[0].length <= 140) return text.slice(m[0].length).trim();
  return text.trim();
}

/** Atomic claims: sentences, and clauses separated by a semicolon. */
export function splitClaims(text: string): string[] {
  const out: string[] = [];
  for (const s of splitSentences(text)) for (const c of s.split(/;\s+/u)) if (c.trim()) out.push(c.trim());
  return out;
}

// ------------------------------------------------------------------------------------------------ rules
/** Verbs and words of intent / evaluation / certainty that a summary must not add. Folded prefixes. */
const INTENT_PREFIXES = [
  "karar",
  "amacl",
  "amaci",
  "dogrulan",
  "dogrula",
  "merak",
  "kanitla",
  "vaat",
  "suclad",
  "itiraf",
  "niyet",
];
/** Softer: common paraphrases, so the entailment pass decides instead of a drop. */
const SOFT_INTENT_PREFIXES = [
  "hedefl",
  "planl",
  "degerlendir",
  "etkile",
  "onayla",
  "reddet",
  "kabul",
  "stratej",
  "kriz",
  "endise",
  "korku",
  "umut",
  "tepki",
  "rekor",
  "tamamen",
  "kesin",
  "tum",
  "butun",
  "hicbir",
  "herkes",
  "daima",
];
/** "Bu rakam ... gösteriyor": a conclusion the source did not draw. */
const INFERENCE_RE =
  /\b(?:bu|bunun|bu durum|bu rakam|bu veri|bu iddia|bu aciklama|bu gelisme)\b[^.!?]*\bgoster(?:iyor|di|ir|ecek)\b/u;

const META_RES = [
  /\bilk (?:once|kez)\b.*\b(?:yayimlan|yer ald|haberinde|sitesinde|uzerinde)/u,
  /\bhaberi ilk once\b/u,
  /\b(?:bu haber|haberde|yazida|metinde)\b/u,
];
const FILLER_RES = [
  /\bonemli bir (?:gelisme|adim|nokta)\b/u,
  /\bdikkat cek/u,
  /\bonem tas/u,
  /\bbuyuk onem/u,
  /\bgundemde\b/u,
  /\bilgiyle\b/u,
  /\bkamuoyunda\b/u,
  /\bgelismeler bekleniyor\b/u,
];

const FUTURE_RE = /(?:[ae]c[ae]k|[ae]c[ae]g)(?:i|in|ini|inin|e|ler|lar|tir|ti|miz|siniz)?$/u;
const PAST_RE = /(?:di|du|ti|tu|dik|duk|tik|tuk|mis|mus)(?:i|ini|inin|k|m|n|niz|ler|lar|tir|ti)?$/u;
const PRESENT_RE = /(?:iyor|uyor|yor)(?:lar|du|um)?$/u;
const NOT_VERBS = new Set(
  "gelecek geleceg gelecegi yedi sekiz dokuz yirmi otuz altmis yetmis seksen doksan radyo stadyum kadi hadi gundem kitaplik".split(
    " ",
  ),
);

type Tense = "future" | "past" | "present";
function tenseOf(tok: string): { tense: Tense; stem: string } | null {
  if (tok.length < 6 || NOT_VERBS.has(tok) || /^\d/u.test(tok)) return null;
  let m = FUTURE_RE.exec(tok);
  if (m) return { tense: "future", stem: tok.slice(0, m.index).slice(0, 5) };
  m = PAST_RE.exec(tok);
  if (m && m.index >= 3) return { tense: "past", stem: tok.slice(0, m.index).slice(0, 5) };
  m = PRESENT_RE.exec(tok);
  if (m && m.index >= 3) return { tense: "present", stem: tok.slice(0, m.index).slice(0, 5) };
  return null;
}

const QUALIFIERS = ["siddetli", "tahmini", "kismen", "gecici", "bazi", "yalnizca", "sadece", "ciddi"];
const SOFT_QUALIFIERS = ["yaklasik"];
const HEDGE_RE =
  /\b(?:iddia|one sur|olabil|olasi|olasilik|muhtemel|sozde|tahmin|gibi gorun|sanilan|belirtilen iddia)/u;
const SPEECH_RE =
  /\b(?:dedi|belirtt|belirtil|aciklad|acikland|bildird|bildiril|aktard|duyurd|duyuruldu|ifade et|savundu|iddia|one surd|kaydetti|vurguld|soyledi|sundu|gore)/u;
const APPROX_RE = /\b(?:yaklasik|civarinda|dolaylarinda|kadar)\b/u;

/** Verbs of quantity, cause, decision and intent: claims with these are worth an entailment check. Folded. */
const RISKY_RE =
  /^(?:art(?:ti|tir|is|ac)|azal|dus(?:ti|tu|ec|uy|er)|yuksel|ulas|asti|asac|karar|amac|hedef|plan|niyet|istiyor|istedi|talep|neden|sebep|yuzunden|sonuc|yalanla|dogrula|reddet|kabul|uyar|tehdit|iddia|sucla|gerekce|bekleni|gosteriyor|gosterdi|kat$)/u;

function riskyClaim(core: string): boolean {
  return foldedTokens(core).some((t) => RISKY_RE.test(t));
}

/** Best corpus sentence for a claim by shared content stems. */
function bestSentence(
  c: Corpus,
  stems: Set<string>,
): { s: Corpus["sentences"][number]; overlap: number } | null {
  let best: { s: Corpus["sentences"][number]; overlap: number } | null = null;
  for (const s of c.sentences) {
    let o = 0;
    for (const x of stems) if (s.stems.has(x)) o++;
    if (!best || o > best.overlap) best = { s, overlap: o };
  }
  return best && best.overlap >= 3 && best.overlap / Math.max(1, stems.size) >= 0.4 ? best : null;
}

function contentStems(tokens: string[], c: Corpus): string[] {
  return tokens
    .filter(
      (t) =>
        t.length >= 4 &&
        !/^\d/u.test(t) &&
        !STOPWORDS.has(t) &&
        !GENERIC.has(t) &&
        !c.outletTokens.has(t) &&
        !GENERIC.has(stem5(t)),
    )
    .map(stem5);
}

export interface ClaimOptions {
  /** the field decides how strict some rules are (key points are short; qualifiers like "yaklaşık" are soft there) */
  field: ClaimField;
}

/** Check one claim against the corpus. */
export function checkClaim(claim: string, c: Corpus, opts: ClaimOptions): ClaimVerdict {
  const lexical = c.englishShare < 0.5;
  const core = stripAttribution(claim) || claim;
  const folded = ` ${foldTr(core)} `;
  const toks = foldedTokens(core);
  const problems: ClaimProblem[] = [];
  const add = (kind: string, detail: string, severity: "drop" | "check" = "drop"): void => {
    problems.push({ kind, detail, severity });
  };

  // 1. meta / filler sentences
  for (const r of META_RES) if (r.test(folded)) add("meta", "sentence about the article itself");
  for (const r of FILLER_RES) if (r.test(folded) && !r.test(c.text)) add("filler", r.source.slice(0, 30));

  // 2. intent / evaluation / certainty words the sources never use
  if (lexical) {
    for (const t of toks) {
      const hit = INTENT_PREFIXES.find((p) => t.startsWith(p));
      if (hit && !corpusHasPrefix(c, hit)) {
        add("intent", hit);
        break;
      }
    }
    for (const t of toks) {
      const hit = SOFT_INTENT_PREFIXES.find((p) => t.startsWith(p));
      if (hit && !corpusHasPrefix(c, hit)) {
        add("intent-soft", hit, "check");
        break;
      }
    }
    if (INFERENCE_RE.test(folded) && !INFERENCE_RE.test(c.text))
      add("inference", "bu ... gösteriyor: conclusion not in the sources");
  }

  // 3. tense: a future verb nobody in the sources uses, or a verb whose only source form has another tense
  const srcTenses = new Map<string, Set<Tense>>();
  let srcHasFuture = false;
  for (const t of c.tokens) {
    const te = tenseOf(t);
    if (!te) continue;
    if (te.tense === "future") srcHasFuture = true;
    const s = srcTenses.get(te.stem) ?? new Set<Tense>();
    s.add(te.tense);
    srcTenses.set(te.stem, s);
  }
  for (const t of lexical ? toks : []) {
    const te = tenseOf(t);
    if (!te) continue;
    const have = srcTenses.get(te.stem);
    if (te.tense === "future" && !srcHasFuture && !/\b(?:gelecek|hedefl|planl|bekle)/u.test(c.text)) {
      add("future", `future verb "${t}" while no source speaks of the future`, "check");
      break;
    }
    if (have && !have.has(te.tense) && (te.tense === "future" || have.has("future"))) {
      // past <-> future is a different event; present for a future event is common usage ("oluşuyor")
      const hard = te.tense === "past" || (te.tense === "future" && !have.has("present"));
      add(
        "tense",
        `${te.stem}: sources ${[...have].join("/")} -> claim ${te.tense}`,
        hard ? "drop" : "check",
      );
      break;
    }
  }

  const cs = contentStems(toks, c);
  const csSet = new Set(cs);
  const best = bestSentence(c, csSet);

  // 4. qualifiers lost: the best-matching source sentence says "şiddetli X" and the claim says "X"
  if (best && lexical) {
    const sTok = best.s.tokens;
    const quals = opts.field === "keyPoint" ? QUALIFIERS : [...QUALIFIERS, ...SOFT_QUALIFIERS];
    for (const q of quals) {
      const i = sTok.indexOf(q);
      if (i < 0 || toks.includes(q)) continue;
      const nextHit = sTok.slice(i + 1, i + 3).some((x) => x.length >= 3 && csSet.has(stem5(x)));
      if (nextHit) {
        add("qualifier", q, SOFT_QUALIFIERS.includes(q) ? "check" : "drop");
        break;
      }
    }
    // "en az" / "en fazla"
    for (const [a, b] of [
      ["en", "az"],
      ["en", "fazla"],
    ] as const) {
      const i = sTok.findIndex((x, k) => x === a && sTok[k + 1] === b);
      if (i >= 0 && !(toks.includes(b) && toks.includes(a))) {
        const nextHit = sTok.slice(i + 2, i + 4).some((x) => x.length >= 3 && csSet.has(stem5(x)));
        if (nextHit) add("qualifier", `${a} ${b}`);
      }
    }
    // hedge lost: the source speaks of an allegation / possibility, the claim states a fact
    if (HEDGE_RE.test(` ${best.s.tokens.join(" ")} `) && !HEDGE_RE.test(folded) && !SPEECH_RE.test(folded))
      add("hedge", "source hedges (iddia / olabilir), claim states a fact", "check");
    // hedge added to an exact number
    if (
      APPROX_RE.test(folded) &&
      !APPROX_RE.test(` ${best.s.tokens.join(" ")} `) &&
      /\d/u.test(core) &&
      !/\byaklasik\b/u.test(c.text)
    )
      add("approx", "claim says approximately, source gives an exact number");
  }

  // 5. statement credited to an outlet whose items do not say it
  const named: string[] = [];
  for (const [outlet, slot] of c.byOutlet) {
    if (outlet.length >= 3 && ` ${foldedTokens(claim).join(" ")} `.includes(` ${outlet} `))
      named.push(outlet);
    void slot;
  }
  if (named.length > 0 && lexical) {
    const nameToks = new Set(named.flatMap((n) => n.split(" ")));
    const own = contentStems(
      toks.filter((t) => !nameToks.has(t)),
      c,
    );
    if (own.length >= 3) {
      const union = new Set<string>();
      for (const n of named) for (const s of c.byOutlet.get(n)?.stems ?? []) union.add(s);
      if (named.some((n) => c.byOutlet.get(n)?.english)) {
        union.clear();
        own.splice(0, own.length);
      }
      const covered = own.filter((s) => union.has(s)).length;
      if (own.length >= 3 && covered / own.length < 0.5)
        add("misattributed", `${named.join(", ")} covers ${covered}/${own.length}`);
    }
  }

  // 6. unsupported vocabulary (paraphrase is fine, a pile of new words is not)
  const novel = toks.filter(
    (t) =>
      t.length >= 6 &&
      !/^\d/u.test(t) &&
      !STOPWORDS.has(t) &&
      !GENERIC.has(t) &&
      !GENERIC.has(stem5(t)) &&
      !c.outletTokens.has(t) &&
      !known(c, t),
  );
  const nContent = Math.max(1, cs.length);
  if (!lexical) {
    if (riskyClaim(core))
      add("cross-lingual", "non-Turkish sources: vocabulary checks off, ask the entailment pass", "check");
  } else if (novel.length >= 2 && novel.length / nContent >= 0.2)
    add("novel", novel.slice(0, 4).join(","), "check");
  else if (novel.length >= 1 && toks.length <= 9) add("novel", novel.slice(0, 3).join(","), "check");
  else if (novel.length === 1) {
    // a single new word: it is usually a paraphrase; keep it a check when it is the predicate (last content word)
    const lastContent = [...toks]
      .reverse()
      .find((t) => t.length >= 4 && !STOPWORDS.has(t) && !GENERIC.has(t));
    const verbLike = (t: string) => tenseOf(t) !== null || /(?:erek|arak|ince|inca)$/u.test(t);
    if (lastContent === novel[0] || verbLike(novel[0] ?? "")) add("novel-predicate", novel[0] ?? "", "check");
  }

  return { text: claim, core, problems, risky: riskyClaim(core) };
}

export interface FieldClaims {
  field: ClaimField;
  /** index of the field instance (key point number, synthesis paragraph number) */
  index: number;
  verdicts: ClaimVerdict[];
}

export interface ClaimInput {
  field: ClaimField;
  index?: number;
  text: string;
}

/** Run the cheap checks over generated texts. */
export function checkTexts(inputs: ClaimInput[], items: ClaimSource[]): FieldClaims[] {
  const corpus = buildClaimCorpus(items);
  return inputs.map((i) => ({
    field: i.field,
    index: i.index ?? 0,
    verdicts: (i.field === "keyPoint" ? [i.text] : splitClaims(i.text)).map((cl) =>
      checkClaim(cl, corpus, { field: i.field }),
    ),
  }));
}

export type { Corpus };
export { buildClaimCorpus };
export const dropReasons = (v: ClaimVerdict): ClaimProblem[] =>
  v.problems.filter((p) => p.severity === "drop");
export const checkReasons = (v: ClaimVerdict): ClaimProblem[] =>
  v.problems.filter((p) => p.severity === "check");
