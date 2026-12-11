import { foldTr } from "@ada/shared";
import { clampExcerpt } from "../content/policy";
import { contentTokens, hasAttribution, splitSentences, truncateWords, wordCount } from "./text";
import type {
  AiInputItem,
  AskGen,
  AskGenPayload,
  DigestGen,
  DigestGenPayload,
  LlmProvider,
  LlmRequest,
  LlmResult,
  LlmTier,
  StoryGen,
} from "./types";

export const EXTRACTIVE_MODEL = "extractive-v1";

export class ProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}

interface Cand {
  text: string;
  item: AiInputItem;
  tokens: Set<string>;
  score: number;
}

const jaccard = (a: Set<string>, b: Set<string>): number => {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
};

/** "Kıbrıs Postası haberine göre": suffix-free, so it is correct for any source name. */
export const attributionPrefix = (sourceName: string): string => `${sourceName} haberine göre`;

/**
 * Trailing attribution for extractive text: "<sentence>, <Outlet> haberine göre." The old opening
 * ("<Outlet> haberine göre: <sentence>") made every teaser start the same way. The sentence keeps its own capital
 * letter and nothing is lowercased, so names survive.
 */
export function attributed(sentence: string, sourceName: string): string {
  const s = sentence.trim().replace(/[\s,;:]+$/u, "");
  const ell = /(?:…|\.\.\.)$/u.test(s);
  const body = ell ? s : s.replace(/[.!?]+$/u, "");
  // a sentence that already names its source or carries an attribution verb needs no second one
  if (hasAttribution(body) || foldTr(body).includes(foldTr(sourceName))) return ell ? body : `${body}.`;
  return `${body}${ell ? "" : ","} ${attributionPrefix(sourceName)}.`;
}

/** Display clamp used for every extracted sentence (180 chars, word boundary). */
const clampSentence = (s: string): string =>
  clampExcerpt(s, { excerptAllowed: true, excerptMax: 300 } as Parameters<typeof clampExcerpt>[1], true);

/**
 * Sentences of an excerpt that can be shown: a trailing fragment without terminal punctuation is dropped when the
 * excerpt looks cut by the feed (feeds truncate at 150-300 characters, often mid-word: "...cezaların artırılması ve fo").
 */
export function completeSentences(excerpt: string): string[] {
  const t = excerpt.replace(/\s+/gu, " ").trim();
  const all = splitSentences(t);
  const cut = t.length >= 140 && !/[.!?"”’')]$/u.test(t);
  const ell = /(?:…|\.\.\.)$/u.test(t);
  if (all.length === 0) return all;
  const last = all[all.length - 1] as string;
  if (cut || ell) {
    // the last fragment is unfinished: drop it, keep the complete sentences before it
    if (all.length > 1) return all.slice(0, -1);
    // a single unfinished sentence: cut back to the last whole word and mark it
    const words = last
      .replace(/(?:…|\.\.\.)$/u, "")
      .trim()
      .split(" ");
    if (!ell && words.length > 6) words.pop(); // the last word may be cut in the middle
    return [`${words.join(" ").replace(/[,;:\-–—]+$/u, "")}…`];
  }
  return all;
}

/** TextRank-style sentence scoring over excerpts (title overlap + lead bias as priors). */
export function rankSentences(items: AiInputItem[], leadTitle: string, query?: string): Cand[] {
  const cands: Cand[] = [];
  for (const item of items) {
    const sents = completeSentences(item.excerpt);
    sents.forEach((s, idx) => {
      if (wordCount(s) < 4) return;
      cands.push({ text: s, item, tokens: new Set(contentTokens(s)), score: 0 });
      const c = cands[cands.length - 1];
      if (c) c.score = idx === 0 ? 0.15 : 0;
    });
  }
  const n = cands.length;
  if (n === 0) return [];
  const sim = (a: Cand, b: Cand): number => {
    if (a.tokens.size < 2 || b.tokens.size < 2) return 0;
    let inter = 0;
    for (const x of a.tokens) if (b.tokens.has(x)) inter++;
    return inter / (Math.log(a.tokens.size + 1) + Math.log(b.tokens.size + 1));
  };
  const w: number[][] = cands.map((a, i) => cands.map((b, j) => (i === j ? 0 : sim(a, b))));
  let r = new Array<number>(n).fill(1 / n);
  const d = 0.85;
  for (let it = 0; it < 25; it++) {
    r = r.map((_, i) => {
      let sum = 0;
      for (let j = 0; j < n; j++) {
        const wj = w[j] ?? [];
        const out = wj.reduce((x, y) => x + y, 0);
        if (out > 0) sum += ((wj[i] ?? 0) / out) * (r[j] ?? 0);
      }
      return (1 - d) / n + d * sum;
    });
  }
  const maxR = Math.max(...r, 1e-9);
  const titleTok = new Set(contentTokens(leadTitle));
  const queryTok = query ? new Set(contentTokens(query)) : null;
  cands.forEach((c, i) => {
    let s = (r[i] ?? 0) / maxR + c.score;
    s *= 1 + jaccard(c.tokens, titleTok);
    if (queryTok) s = (queryTok.size ? jaccard(c.tokens, queryTok) * 3 : 0) + s * 0.2;
    c.score = s;
  });
  return cands.sort((a, b) => b.score - a.score);
}

/** Greedy pick of non-redundant sentences, preferring new sources first. */
function pickDiverse(c: Cand[], max: number, perSourceFirst = true): Cand[] {
  const out: Cand[] = [];
  const seenSources = new Set<string>();
  const ok = (x: Cand) => out.every((y) => jaccard(x.tokens, y.tokens) < 0.55);
  if (perSourceFirst)
    for (const x of c) {
      if (out.length >= max) break;
      if (!seenSources.has(x.item.sourceId) && ok(x)) {
        out.push(x);
        seenSources.add(x.item.sourceId);
      }
    }
  for (const x of c) {
    if (out.length >= max) break;
    if (!out.includes(x) && ok(x)) out.push(x);
  }
  return out;
}

const byTime = (a: Cand, b: Cand) => Date.parse(a.item.publishedAt) - Date.parse(b.item.publishedAt);

export function extractiveStory(items: AiInputItem[], leadShortId: string, wantSynthesis: boolean): StoryGen {
  const lead = items.find((i) => i.shortId === leadShortId) ?? items[0];
  const leadTitle = lead?.title ?? "";
  const ranked = rankSentences(items, leadTitle);
  const sources = new Set(items.map((i) => i.sourceId));

  // summary: best sentence (+ one from another source when it fits in 55 words)
  const top = ranked[0];
  const parts: string[] = [];
  if (top) {
    parts.push(attributed(clampSentence(top.text), top.item.sourceName));
    const second = ranked.find(
      (c) => c !== top && c.item.sourceId !== top.item.sourceId && jaccard(c.tokens, top.tokens) < 0.5,
    );
    if (second && wordCount(parts[0] ?? "") + wordCount(second.text) + 4 <= 55)
      parts.push(attributed(clampSentence(second.text), second.item.sourceName));
  }
  const summary = truncateWords(parts.join(" "), 60);

  const kp = pickDiverse(ranked, 5).sort(byTime);
  const keyPoints = kp.map((c) => ({
    text: truncateWords(clampSentence(c.text), 18),
    evidence: [c.item.shortId],
  }));

  let synthesis: string | null = null;
  if (wantSynthesis && sources.size >= 2) {
    const per = pickDiverse(ranked, 4).sort(byTime);
    const sentences = per.map((c) => attributed(clampSentence(c.text), c.item.sourceName));
    const paras: string[] = [];
    for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join(" "));
    const joined = paras.join("\n\n");
    synthesis = wordCount(joined) >= 40 ? joined : null; // too little material for an own-words text
  }
  return { headline: leadTitle || null, summary, why: null, keyPoints, synthesis };
}

export function extractiveDigest(p: DigestGenPayload): DigestGen {
  return { lines: p.stories.map((s) => ({ shortId: s.shortId, line: truncateWords(s.summary, 40) })) };
}

export function extractiveAsk(p: AskGenPayload): AskGen {
  const items: AiInputItem[] = [];
  const storyOf = new Map<string, string>();
  for (const s of p.stories)
    s.items.forEach((it, i) => {
      const id = `${s.shortId}:${i}`;
      storyOf.set(id, s.shortId);
      items.push({
        articleId: id,
        shortId: id,
        sourceId: `${s.shortId}|${it.sourceName}`,
        sourceName: it.sourceName,
        title: s.headline,
        excerpt: it.excerpt,
        publishedAt: it.publishedAt,
      });
    });
  const qStems = new Set(contentTokens(p.question).map((t) => t.slice(0, 5)));
  const ranked = rankSentences(items, p.question, p.question).filter(
    (c) => c.score > 0.25 && [...c.tokens].some((t) => qStems.has(t.slice(0, 5))),
  );
  const pick = pickDiverse(ranked, 3);
  if (pick.length === 0) {
    // headline-level fallback: stories whose headline shares a question stem (headlines are always displayable)
    const hits = p.stories
      .filter((s) => contentTokens(s.headline).some((t) => qStems.has(t.slice(0, 5))) && s.items[0])
      .slice(0, 3);
    if (hits.length === 0) return { answer: "", cited: [], refuse: true };
    return {
      answer: hits
        .map(
          (s) => `${attributionPrefix(s.items[0]?.sourceName ?? "")}: ${s.headline.replace(/[.!?]+$/u, "")}.`,
        )
        .join(" "),
      cited: hits.map((s) => s.shortId),
      refuse: false,
    };
  }
  const answer = pick
    .map((c) => `${attributionPrefix(c.item.sourceName)}: ${clampSentence(c.text)}`)
    .join(" ");
  const cited = [...new Set(pick.map((c) => storyOf.get(c.item.shortId) ?? ""))].filter(Boolean);
  return { answer, cited, refuse: false };
}

/** No-key provider: deterministic, offline, free. Never translates (throws ProviderUnavailableError). */
export class ExtractiveProvider implements LlmProvider {
  readonly name = "extractive";
  modelFor(_tier: LlmTier): string {
    return EXTRACTIVE_MODEL;
  }
  async complete(req: LlmRequest): Promise<LlmResult> {
    const t0 = Date.now();
    const p = req.payload;
    let data: unknown;
    switch (p.task) {
      case "story":
        data = extractiveStory(p.items, p.leadShortId, p.wantSynthesis);
        break;
      case "article":
        data = extractiveStory(p.items, p.items[0].shortId, false);
        break;
      case "digest":
        data = extractiveDigest(p);
        break;
      case "ask":
        data = extractiveAsk(p);
        break;
      case "translate":
        throw new ProviderUnavailableError("extractive provider cannot translate");
    }
    return {
      data,
      usage: { tokensIn: 0, tokensOut: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
      costUsd: 0,
      model: EXTRACTIVE_MODEL,
      latencyMs: Date.now() - t0,
    };
  }
}
