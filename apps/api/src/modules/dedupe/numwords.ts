/**
 * Number words -> digits for the count guards. "bir tanker" (one tanker) vs "5 tanker" must register as different
 * counts even though one of them has no digit. Input is folded text (foldTr: lower-case ASCII).
 * Ambiguous words ("bir" = a/one, "yedi" = ate/7, "alti" = under/6) only count when a counted noun follows.
 */
const TR: Record<string, number> = {
  iki: 2,
  uc: 3,
  dort: 4,
  bes: 5,
  sekiz: 8,
  dokuz: 9,
  on: 10,
  yirmi: 20,
  otuz: 30,
  kirk: 40,
  elli: 50,
  altmis: 60,
  yetmis: 70,
  seksen: 80,
  doksan: 90,
};
const TR_AMBIGUOUS: Record<string, number> = { bir: 1, yedi: 7, alti: 6 };
const EN: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};
const EN_AMBIGUOUS: Record<string, number> = { one: 1 };

/** Nouns (folded stems) that are counted: people/casualty units and countable objects. */
const COUNTED_LONG =
  "kisi|olu|yarali|kayip|tutuklu|gozalti|sanik|hasta|vaka|cocuk|ogrenci|asker|polis|sivil|turist|gocmen|isci|mahkum|rehine|tanker|gemi|ucak|helikopter|arac|otobus|kamyon|tren|bina|okul|fuze|dron|iha|silah|bomba|konteyner|firma|sirket|banka|takim|milletvekili|bakan|saldiri|patlama|deprem|yangin|kaza|killed|dead|injured|people|person|children|students|soldiers|police|civilians|tankers?|ships?|vessels?|planes?|aircraft|helicopters?|vehicles?|buses|trucks?|trains?|buildings?|houses|schools?|missiles?|drones?|weapons?|countries|arrested|hostages|migrants|workers|teams?|attacks?|explosions?|earthquakes?|fires?|crashes";
/** short stems that would otherwise match inside other words (can/cankiri, il/ilcede, ev/evet) must match whole */
const COUNTED_SHORT = "ev|evler|tir|tirlar|can|il|ulke|ulkeler";
const COUNTED_RE = new RegExp(`^(?:(?:${COUNTED_LONG})|(?:${COUNTED_SHORT})$)`);

/** Replace number words by digits, compound tens+units ("yirmi bes" -> 25) included. */
export function numberWordsToDigits(folded: string, lang: string): string {
  const sure = lang === "en" ? EN : TR;
  const amb = lang === "en" ? EN_AMBIGUOUS : TR_AMBIGUOUS;
  const toks = folded.split(/(\s+)/); // keep separators
  const out: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i] as string;
    if (/^\s+$/.test(t) || t === "") {
      out.push(t);
      continue;
    }
    const bare = t.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
    const clean = (x: string | undefined) => (x ?? "").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
    const next = clean(toks[i + 2]);
    // "bir petrol tankerinde": a counted noun within the next two words
    const near = COUNTED_RE.test(next) || COUNTED_RE.test(clean(toks[i + 4]));
    let v: number | undefined = sure[bare];
    if (v === undefined && amb[bare] !== undefined && near) v = amb[bare];
    if (v === undefined) {
      out.push(t);
      continue;
    }
    // tens followed by a unit word: "yirmi bes"
    if (lang !== "en" && v >= 20 && v % 10 === 0) {
      const u = TR[next] ?? (next === "bir" ? 1 : next === "yedi" ? 7 : next === "alti" ? 6 : undefined);
      if (u !== undefined && u < 10) {
        v += u;
        i += 2;
      }
    }
    out.push(t.replace(bare, String(v)));
  }
  return out.join("");
}

/**
 * Counts of countable OBJECTS in a headline: noun -> counts ("5 tanker" -> tanker: {5}). Casualty units are handled by
 * events.ts countFactsOf; this covers things whose number says WHICH event it is (one tanker vs five tankers).
 */
const OBJECTS =
  /\b(\d+)\s+(?:[a-z0-9]+\s+){0,2}?(tanker|gemi|ucak|helikopter|arac|otobus|kamyon|tren|bina|ev|okul|fuze|dron|iha|silah|bomba|konteyner|firma|sirket|banka|takim|milletvekili|bakan|ulke|ilce|koy|tankers?|ships?|vessels?|planes?|aircraft|helicopters?|vehicles?|buses|trucks?|trains?|buildings?|houses|schools?|missiles?|drones?|countries|teams?)[a-z]*\b/g;
const OBJ_CANON = (n: string) => n.replace(/(ler|lar|s|es)$/, "");

export function objectCountsOf(digitsText: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of digitsText.matchAll(OBJECTS)) {
    const noun = OBJ_CANON(m[2] as string);
    const set = out.get(noun) ?? new Set<string>();
    set.add(m[1] as string);
    out.set(noun, set);
  }
  return out;
}

/** Same counted object, different counts, no common number ("1 tanker" vs "5 tanker"). */
export function objectCountConflict(a: Map<string, Set<string>>, b: Map<string, Set<string>>): boolean {
  for (const [noun, na] of a) {
    const nb = b.get(noun);
    if (!nb) continue;
    let shared = false;
    for (const x of na) if (nb.has(x)) shared = true;
    // rounded or hedged figures ("704 bin" vs "700 binden fazla"): within 6 % and at least 100 is the same count
    for (const x of na)
      for (const y of nb) {
        const u = Number.parseFloat(x.replace(/\./g, "").replace(",", "."));
        const v = Number.parseFloat(y.replace(/\./g, "").replace(",", "."));
        if (u >= 100 && v >= 100 && Math.abs(u - v) / Math.max(u, v) <= 0.06) shared = true;
      }
    if (!shared) return true;
  }
  return false;
}
