import { foldTr, toLowerTr, toUpperTr } from "@ada/shared";
import { collapseWhitespace, decodeEntities, htmlToText } from "../../../lib";

/** Short all-caps tokens that must stay upper-case when a shouting headline is sentence-cased. */
const KEEP_UPPER = new Set([
  "KKTC",
  "TC",
  "ABD",
  "AB",
  "BM",
  "UBP",
  "CTP",
  "DP",
  "TDP",
  "HP",
  "YDP",
  "BKP",
  "KTFF",
  "BRT",
  "TAK",
  "NATO",
  "AVM",
  "TL",
  "EUR",
  "USD",
  "GBP",
  "SMS",
  "TV",
  "FIFA",
  "UEFA",
  "KIB-TEK",
  "KIBTEK",
  "LTB",
  "DAÜ",
  "YDÜ",
  "GAÜ",
  "UKÜ",
  "LAÜ",
  "EMU",
  "COVID",
  "VAR",
  "VIP",
  "ODTÜ",
  "TRT",
  "CNN",
  "BBC",
  "GSM",
  "KTAMS",
  "KTÖS",
  "KTOEÖS",
  "EL-SEN",
  "TÜRK-SEN",
  "IMF",
  "OECD",
  "PKK",
  "AKP",
  "CHP",
  "MHP",
  "AI",
  "GKRY",
]);

function letters(s: string): string[] {
  return s.match(/\p{L}/gu) ?? [];
}

/** True when the headline is (mostly) upper case: >= 8 letters and >= 80 % of them capitals. */
export function isShouting(title: string): boolean {
  const l = letters(title);
  if (l.length < 8) return false;
  const up = l.filter((c) => c === toUpperTr(c) && c !== toLowerTr(c)).length;
  return up / l.length >= 0.8;
}

/** tr-TR sentence case for ALL-CAPS headlines (I -> ı, İ -> i), keeping known acronyms. */
export function sentenceCaseTr(title: string): string {
  const lowered = toLowerTr(title);
  const words = title.split(/(\s+)/);
  const lowWords = lowered.split(/(\s+)/);
  let startOfSentence = true;
  const out = lowWords.map((w, i) => {
    if (/^\s+$/.test(w) || w === "") return w;
    const orig = words[i] ?? w;
    const bare = orig.replace(/[^\p{L}\p{N}-]/gu, "");
    let res = w;
    if (KEEP_UPPER.has(bare) || KEEP_UPPER.has(toUpperTr(bare))) {
      res = orig;
    } else if (startOfSentence) {
      const idx = w.search(/\p{L}/u);
      if (idx >= 0) res = w.slice(0, idx) + toUpperTr(w.charAt(idx)) + w.slice(idx + 1);
    }
    startOfSentence = /[.!?:]["”’')]*$/.test(w) && w.length > 1;
    return res;
  });
  return out.join("");
}

function suffixPatterns(sourceNames: string[]): RegExp[] {
  const pats: RegExp[] = [];
  for (const n of sourceNames) {
    const f = foldTr(n);
    if (f.length >= 3)
      pats.push(new RegExp(`\\s*[-–—|:]\\s*${f.split(" ").map(escapeRe).join("\\s+")}\\s*$`, "i"));
  }
  return pats;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Remove a trailing " - Source" / " | Source" when it names the publisher. */
export function stripSourceSuffix(title: string, sourceNames: string[]): string {
  // match on folded text but cut the original at the same relative index
  const m = /\s*[-–—|]\s*([^-–—|]{2,48})\s*$/.exec(title);
  if (!m) return title;
  const tail = foldTr(m[1] ?? "").replace(/^www\./, "");
  const heads = sourceNames.map((n) => foldTr(n).replace(/^www\./, ""));
  const hit = heads.some(
    (h) =>
      h.length >= 3 &&
      (tail === h || tail === h.replace(/\s+/g, "") || tail.replace(/\s+/g, "") === h.replace(/\s+/g, "")),
  );
  if (!hit) return title;
  const cut = title.slice(0, m.index).trimEnd();
  return cut.length >= 8 ? cut : title;
}

export interface CleanTitleOptions {
  sourceNames?: string[];
}
export function cleanTitle(raw: string, o: CleanTitleOptions = {}): string {
  let t = htmlToText(decodeEntities(decodeEntities(raw)));
  t = collapseWhitespace(t.replace(/[​-‍﻿]/g, ""));
  t = t.replace(/\s*\.{3,}\s*$/u, "…").replace(/\s*…\s*$/u, "…");
  if (o.sourceNames?.length) t = stripSourceSuffix(t, o.sourceNames);
  if (isShouting(t)) t = sentenceCaseTr(t);
  return t.trim();
}

/** Drupal "submitted by" header some CMSs prepend to the teaser: "administrator Sa, 11/24/2026 - 16:21". */
const HEAD_PATTERNS: RegExp[] = [
  /^\s*\S{3,24}\s+(?:Pt|Sa|Ça|Pe|Cu|Ct|Pz|Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s*\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*\d{1,2}:\d{2}\s*/u,
];

const TAIL_PATTERNS: RegExp[] = [
  /\s*\[(?:…|\.\.\.|&#8230;|&hellip;)\]\s*$/iu,
  /\s*(?:The post|Bu yazı)\b.*?(?:appeared first on|first appeared on|ilk olarak|ilk önce|ilk kez).*$/isu,
  /\s*Devamını oku\s*[»>…]*\s*$/iu,
  /\s*Devamı için tıklayın\.?\s*$/iu,
  /\s*Read more\s*[»>…]*\s*$/iu,
  /\s*Continue reading\b.*$/iu,
];

/** Sanitize a feed description into excerpt text (no truncation). */
export function cleanExcerptText(html: string | null | undefined): string {
  let t = htmlToText(html ?? "");
  for (const re of HEAD_PATTERNS) t = t.replace(re, "");
  for (const re of TAIL_PATTERNS) t = t.replace(re, "");
  return collapseWhitespace(t);
}

// ---- language detection ----
const TR_WORDS = new Set(
  "ve bir bu için ile da de ki daha çok olarak gibi ancak ama veya sonra kadar göre tarafından olan oldu olduğu etti edildi var yok değil bugün yarın dün her tüm ise bunun ayrıca ancak açıkladı belirtti dedi başkanı bakanı".split(
    " ",
  ),
);
const EN_WORDS = new Set(
  "the and of to in for is on with that at by from as are was were has have had will be been this which their about after over said says it its not but also more they who his her an or new into out up".split(
    " ",
  ),
);

export type Lang = "tr" | "en" | "other";

/** Simple, deterministic language guess (tr / en / other), biased by the source language on ties. */
export function detectLanguage(text: string, hint?: string): Lang {
  const s = text.normalize("NFC");
  const letterCount = letters(s).length;
  if (letterCount < 6) return hint === "tr" || hint === "en" ? hint : "other";
  const nonLatin = (s.match(/[Ͱ-ϿЀ-ӿ֐-ۿݐ-ݿ]/g) ?? []).length;
  if (nonLatin / letterCount > 0.4) return "other";
  const trChars = (s.match(/[çğıöşüÇĞİÖŞÜ]/g) ?? []).length;
  const tokens = toLowerTr(s)
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  let tr = trChars * 1.5;
  let en = 0;
  for (const w of tokens) {
    if (TR_WORDS.has(w)) tr += 1;
    if (EN_WORDS.has(w)) en += 1;
  }
  if (tr === 0 && en === 0) return hint === "tr" || hint === "en" ? hint : "other";
  if (Math.abs(tr - en) < 1) return hint === "tr" || hint === "en" ? hint : en > 0 ? "en" : "tr";
  return tr > en ? "tr" : "en";
}
