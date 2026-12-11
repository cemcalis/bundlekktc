import { ESLE_PAIRS, gameNumber } from "@ada/shared";
import bankRaw from "../../../data/games/esle-bank.json";
import { rngFrom, shuffled } from "./rng";

interface Relation {
  id: string;
  tr: string;
  en: string;
  pairs: [string, string][];
}
const BANK = bankRaw as Relation[];

export interface EsleBoard {
  date: string;
  number: number;
  /** cards[i].id === i; partner[i] is the id of the matching card. */
  cards: { id: number; text: string }[];
  partner: number[];
  relation: { tr: string; en: string }[];
}

/** 3 relations x 2 pairs, shuffled. Deterministic per date; card texts are unique so a match is never ambiguous. */
export function esleBoardFor(date: string, salt = ""): EsleBoard {
  const rnd = rngFrom(`ada-esle|${salt}|${date}`);
  for (let attempt = 0; attempt < 50; attempt++) {
    const rels = shuffled(BANK, rnd).slice(0, ESLE_PAIRS / 2);
    const picked: { a: string; b: string; rel: Relation }[] = [];
    for (const rel of rels)
      for (const [a, b] of shuffled(rel.pairs, rnd).slice(0, 2)) picked.push({ a, b, rel });
    const texts = picked.flatMap((p) => [p.a, p.b]);
    if (new Set(texts.map((t) => t.toLowerCase())).size !== texts.length) continue;
    // Position of each card, then a flip of which side of a pair comes "first" is irrelevant after the shuffle.
    const items = shuffled(
      picked.flatMap((p, pi) => [
        { text: p.a, pair: pi },
        { text: p.b, pair: pi },
      ]),
      rnd,
    );
    const partner = items.map((it, i) => items.findIndex((o, j) => j !== i && o.pair === it.pair));
    return {
      date,
      number: gameNumber(date),
      cards: items.map((it, i) => ({ id: i, text: it.text })),
      partner,
      relation: items.map((it) => ({ tr: picked[it.pair]?.rel.tr ?? "", en: picked[it.pair]?.rel.en ?? "" })),
    };
  }
  throw new Error("esle: could not build a board (bank too small)");
}

export function esleCheck(board: EsleBoard, a: number, b: number) {
  const match = a !== b && board.partner[a] === b;
  return { match, relation: match ? (board.relation[a] ?? null) : null };
}

export function esleReveal(board: EsleBoard, lang: "tr" | "en") {
  const seen = new Set<number>();
  const pairs: { a: number; b: number; relation: string }[] = [];
  board.cards.forEach((c) => {
    const p = board.partner[c.id] as number;
    if (seen.has(c.id) || seen.has(p)) return;
    seen.add(c.id);
    seen.add(p);
    pairs.push({ a: c.id, b: p, relation: board.relation[c.id]?.[lang] ?? "" });
  });
  return pairs;
}
