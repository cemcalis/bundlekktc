import { sigmoid } from "./model";
import type { LabelledPair } from "./pairs";
import {
  fitStoryLogistic,
  STORY_FEATURES,
  STORY_PARAMS,
  type StoryWeights,
  storyFeatures,
  storyLogit,
  storyVec,
  storyVeto,
} from "./story-model";
import {
  type LabelledStoryPair,
  loadStoryPairs,
  loadStoryVectors,
  singletonStoryPairs,
  storyCorpusOf,
} from "./story-pairs";

export interface Item {
  p: LabelledStoryPair;
  f: ReturnType<typeof storyFeatures>;
  x: ReturnType<typeof storyVec>;
  veto: string | null;
}

const mk = (c: ReturnType<typeof storyCorpusOf>): Item[] =>
  c.pairs.map(({ p, a, b }) => {
    const f = storyFeatures(a, b, c.idf);
    return { p, f, x: storyVec(f), veto: storyVeto(f) };
  });

export const probOf = (it: Item, w: StoryWeights) => sigmoid(storyLogit(it.f, w));

/** Features of the labelled story pairs (and, unless `noArt`, the article pairs read as one-article stories). */
export function loadStoryItems(opts: {
  fixtureDir: string;
  pairs: LabelledPair[];
  articleVectors: Map<string, Float32Array>;
  noArt?: boolean;
}): { own: Item[]; art: Item[] } {
  const sp = loadStoryPairs(`${opts.fixtureDir}/story-pairs.jsonl`);
  const own = mk(storyCorpusOf(sp, loadStoryVectors(`${opts.fixtureDir}/story-vectors.json`)));
  const art = opts.noArt ? [] : mk(storyCorpusOf(singletonStoryPairs(opts.pairs), opts.articleVectors));
  return { own, art };
}

export const trainable = (it: Item) => it.p.label !== "d" && !it.veto;
export function fitItems(items: Item[], o: { iters?: number; l2?: number; lr?: number } = {}): StoryWeights {
  return fitStoryLogistic(
    items
      .filter(trainable)
      .map((it) => ({ x: it.x, y: it.p.label === "s" ? 1 : 0, w: it.p.n >= 100_000 ? 0.5 : 1 })),
    { iters: o.iters ?? 8000, l2: o.l2 ?? 0.0005, ...(o.lr !== undefined ? { lr: o.lr } : {}) },
  );
}

/** Out-of-fold probability of every story pair (vetoed pairs get their probability too, the veto decides later). */
export function oofProbs(
  own: Item[],
  art: Item[],
  k: number,
  o: { iters?: number; l2?: number; lr?: number } = {},
) {
  const out = new Map<number, number>();
  for (let fold = 0; fold < k; fold++) {
    const w = fitItems([...own.filter((it) => it.p.n % k !== fold), ...art], o);
    for (const it of own.filter((i) => i.p.n % k === fold)) out.set(it.p.n, probOf(it, w));
  }
  return out;
}

export interface Metrics {
  merged: number;
  fm: number;
  dMerged: number;
  tpS: number;
  precision: number;
  recallS: number;
  sTotal: number;
}
export function metricsAt(own: Item[], prob: (it: Item) => number, th: number): Metrics {
  const sTotal = own.filter((i) => i.p.label === "s").length;
  const m = own.filter((i) => !i.veto && prob(i) >= th);
  const fm = m.filter((i) => i.p.label === "n").length;
  const tpS = m.filter((i) => i.p.label === "s").length;
  return {
    merged: m.length,
    fm,
    dMerged: m.filter((i) => i.p.label === "d").length,
    tpS,
    precision: m.length ? 1 - fm / m.length : 1,
    recallS: sTotal ? tpS / sTotal : 0,
    sTotal,
  };
}

const f3 = (x: number) => x.toFixed(3);

export function runStoryEval(opts: {
  fixtureDir: string;
  pairs: LabelledPair[];
  articleVectors: Map<string, Float32Array>;
  cv: number;
  iters: number;
  l2: number;
  lr?: number;
  list: boolean;
  noArt: boolean;
  fit: boolean;
}): void {
  const { own, art } = loadStoryItems(opts);
  const count = (l: string) => own.filter((i) => i.p.label === l).length;
  console.log(
    `story pairs=${own.length} (s=${count("s")} d=${count("d")} n=${count("n")}) + ${art.length} article pairs as one-article stories`,
  );
  const vetoes = new Map<string, { s: number; d: number; n: number }>();
  for (const it of own)
    if (it.veto) {
      const v = vetoes.get(it.veto) ?? { s: 0, d: 0, n: 0 };
      v[it.p.label]++;
      vetoes.set(it.veto, v);
    }
  console.log(
    "vetoes (blocked s / d / n):",
    JSON.stringify([...vetoes].map(([k, v]) => `${k} ${v.s}/${v.d}/${v.n}`)),
  );
  const oof = oofProbs(own, art, opts.cv, opts);
  console.log(
    `--- ${opts.cv}-fold out-of-fold story merge metrics (vetoes applied; d merged counts as not false) ---`,
  );
  for (const th of [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95]) {
    const m = metricsAt(own, (it) => oof.get(it.p.n) ?? 0, th);
    console.log(
      `  p>=${th}: merged=${m.merged} falseMerges=${m.fm} (+${m.dMerged} development) precision=${f3(m.precision)} recall(s)=${f3(m.recallS)} (${m.tpS}/${m.sTotal})`,
    );
  }
  const w = fitItems([...own, ...art], opts);
  const ins = metricsAt(own, (it) => probOf(it, w), STORY_PARAMS.merge);
  console.log(
    `in-sample @${STORY_PARAMS.merge}: merged=${ins.merged} FM=${ins.fm} precision=${f3(ins.precision)} recall(s)=${f3(ins.recallS)}`,
  );
  const th = Number(process.env.STORY_TH ?? STORY_PARAMS.merge);
  if (opts.list) {
    for (const it of own) {
      const p = oof.get(it.p.n) ?? 0;
      if (!it.veto && p >= th && it.p.label === "n")
        console.log(
          `FALSE MERGE #${it.p.n} p=${f3(p)} [${it.p.kind}]\n  A ${it.p.a.title}\n  B ${it.p.b.title}`,
        );
    }
    for (const it of own) {
      const p = oof.get(it.p.n) ?? 0;
      if (it.p.label === "s" && (it.veto || p < th))
        console.log(
          `MISSED #${it.p.n} p=${f3(p)} veto=${it.veto ?? "-"} cosC=${it.f.cosC?.toFixed(2)} [${it.p.kind}]\n  A ${it.p.a.title}\n  B ${it.p.b.title}`,
        );
    }
    for (const it of own) {
      const p = oof.get(it.p.n) ?? 0;
      if (!it.veto && p >= th && it.p.label === "d")
        console.log(`DEV-MERGED #${it.p.n} p=${f3(p)}\n  A ${it.p.a.title}\n  B ${it.p.b.title}`);
    }
  }
  if (opts.fit) {
    console.log("--- full-set weights (paste into story-model.ts STORY_WEIGHTS) ---");
    console.log(
      JSON.stringify(
        Object.fromEntries(STORY_FEATURES.map((k) => [k, Math.round(w[k] * 100) / 100])),
        null,
        2,
      ),
    );
  }
}

/**
 * Judge calibration on the labelled story pairs whose out-of-fold probability lies in the judge band: ask the local
 * LLM about the two lead articles, apply the vetoes, and report the combined policy (model >= merge OR judged same).
 * Answers are cached on disk (resumable); `offline` only re-scores the cache.
 */
export async function runStoryJudgeEval(opts: {
  fixtureDir: string;
  pairs: LabelledPair[];
  articleVectors: Map<string, Float32Array>;
  cachePath: string;
  client: import("./judge").JudgeClient;
  offline: boolean;
  limit: number;
  lo: number;
  hi: number;
}): Promise<void> {
  const { existsSync, readFileSync, writeFileSync } = await import("node:fs");
  const { applyVetoes, judgePair } = await import("./judge");
  const { own, art } = loadStoryItems(opts);
  const oof = oofProbs(own, art, 5);
  const cache: Record<string, { llm: string | null; reason: string; ms: number }> = existsSync(opts.cachePath)
    ? JSON.parse(readFileSync(opts.cachePath, "utf8"))
    : {};
  const band = own
    .filter((it) => !it.veto && (oof.get(it.p.n) ?? 0) >= opts.lo && (oof.get(it.p.n) ?? 0) < opts.hi)
    .slice(0, opts.limit);
  console.log(
    `judge band [${opts.lo},${opts.hi}) holds ${band.length} labelled story pairs (s=${band.filter((i) => i.p.label === "s").length} d=${band.filter((i) => i.p.label === "d").length} n=${band.filter((i) => i.p.label === "n").length})`,
  );
  const side = (s: import("./story-pairs").StoryPairSide) => {
    const a = s.arts[0] as (typeof s.arts)[number];
    return { id: a.id, title: a.title, excerpt: a.excerpt, at: a.at, source: a.src };
  };
  let done = 0;
  for (const it of band) {
    const x = side(it.p.a);
    const y = side(it.p.b);
    const key = `${x.id}|${y.id}`;
    if (cache[key] || opts.offline) continue;
    const [first, second] = x.at <= y.at ? [x, y] : [y, x];
    const j = await judgePair(opts.client, first, second, {
      f: it.f.lf,
      rule: null,
      p: oof.get(it.p.n) ?? 0,
    });
    if (j.llm === null && j.reason.startsWith("error:")) {
      console.log(`  error on #${it.p.n}: ${j.reason}`);
      continue;
    }
    cache[key] = { llm: j.llm, reason: j.reason, ms: j.ms };
    if (++done % 5 === 0) {
      writeFileSync(opts.cachePath, JSON.stringify(cache));
      process.stdout.write(`\r${done}/${band.length}`);
    }
  }
  writeFileSync(opts.cachePath, JSON.stringify(cache));
  const pos = (v: string | null) => v === "same" || v === "development";
  const rows = band.map((it) => {
    const c = cache[`${side(it.p.a).id}|${side(it.p.b).id}`];
    const llm = (c?.llm ?? null) as "same" | "development" | "different" | null;
    const v = llm
      ? applyVetoes(llm, { f: it.f.lf, rule: null, p: oof.get(it.p.n) ?? 0 })
      : { final: "different" as const, vetoed: "no-answer" };
    return { it, llm, final: v.final, vetoed: v.vetoed, reason: c?.reason ?? "" };
  });
  const tally = (pred: (r: (typeof rows)[number]) => boolean) => {
    const sel = rows.filter(pred);
    return {
      n: sel.length,
      s: sel.filter((r) => r.it.p.label === "s").length,
      d: sel.filter((r) => r.it.p.label === "d").length,
      nn: sel.filter((r) => r.it.p.label === "n").length,
    };
  };
  console.log(
    `\njudge raw said same/development: ${JSON.stringify(tally((r) => pos(r.llm)))}; said different: ${JSON.stringify(tally((r) => r.llm === "different"))}`,
  );
  console.log(`judge after vetoes merges:        ${JSON.stringify(tally((r) => pos(r.final)))}`);
  console.log(`  only 'same' (not development):  ${JSON.stringify(tally((r) => r.final === "same"))}`);
  const avg = Math.round(
    Object.values(cache).reduce((a, c) => a + c.ms, 0) / Math.max(1, Object.keys(cache).length),
  );
  console.log(`avg ${avg} ms per call over ${Object.keys(cache).length} cached answers`);
  const sTotal = own.filter((i) => i.p.label === "s").length;
  const judged = new Map(rows.map((r) => [r.it.p.n, r]));
  for (const mode of ["any", "same"] as const) {
    let merged = 0;
    let fm = 0;
    let tp = 0;
    let dm = 0;
    for (const it of own) {
      if (it.veto) continue;
      const p = oof.get(it.p.n) ?? 0;
      let yes = p >= opts.hi;
      const j = judged.get(it.p.n);
      if (!yes && j) yes = mode === "any" ? pos(j.final) : j.final === "same";
      if (!yes) continue;
      merged++;
      if (it.p.label === "n") fm++;
      if (it.p.label === "s") tp++;
      if (it.p.label === "d") dm++;
    }
    console.log(
      `policy model>=${opts.hi} OR judge(${mode}): merged=${merged} FM=${fm} (+${dm} development) precision=${(1 - fm / Math.max(1, merged)).toFixed(3)} recall(s)=${(tp / sTotal).toFixed(3)} (${tp}/${sTotal})`,
    );
  }
  const modelOnly = metricsAt(own, (it) => oof.get(it.p.n) ?? 0, opts.hi);
  console.log(
    `model only >= ${opts.hi}: merged=${modelOnly.merged} FM=${modelOnly.fm} precision=${modelOnly.precision.toFixed(3)} recall(s)=${modelOnly.recallS.toFixed(3)}`,
  );
  for (const r of rows) {
    if (pos(r.final) && r.it.p.label === "n")
      console.log(
        `JUDGE FALSE MERGE #${r.it.p.n} ${r.llm}: ${r.reason}\n  A ${r.it.p.a.title}\n  B ${r.it.p.b.title}`,
      );
  }
}
