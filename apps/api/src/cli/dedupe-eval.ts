import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createDb } from "../db";
import { createTestDb } from "../db/testing";
import {
  backfillEmbeddings,
  contentHash,
  EMBED_RECIPE,
  embedTextOf,
  OllamaEmbedder,
} from "../modules/dedupe/embed";
import { fitLogistic } from "../modules/dedupe/fit";
import {
  applyVetoes,
  isBorderline,
  JUDGE_BAND,
  JUDGE_PROMPT_VERSION,
  type JudgeClient,
  judgePair,
  OllamaJudge,
} from "../modules/dedupe/judge";
import { DEDUPE_PARAMS, decidePair, vectorOf, type Weights } from "../modules/dedupe/model";
import {
  corpusOf,
  type FixtureVectors,
  type LabelledPair,
  loadFixtureVectors,
  loadPairs,
} from "../modules/dedupe/pairs";
import {
  loadFixtureArticles,
  prepareReplayDb,
  runReplay,
  runReplayJudged,
  runStoryPassReplay,
  summarize,
} from "../modules/dedupe/replay";
import { runStoryEval, runStoryJudgeEval } from "../modules/dedupe/story-eval";
import { findSuspectDuplicates } from "../modules/dedupe/suspects";
import { encodeF16 } from "../modules/dedupe/vec";

/**
 * Dedupe evaluation harness.
 *   pnpm --filter @ada/api dedupe:eval                 pair-mode metrics on test/fixtures/dedupe/pairs.jsonl
 *   pnpm --filter @ada/api dedupe:eval --fit [--cv 5]  refit the logistic weights (prints a WEIGHTS block)
 *   pnpm --filter @ada/api dedupe:eval --list          also print every false merge / missed merge
 * Labels: s = same event (must merge), d = later development / related (may merge), n = different (never merge).
 */
const here = dirname(fileURLToPath(import.meta.url));
const PAIRS = resolve(here, "../../test/fixtures/dedupe/pairs.jsonl");
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const VECTORS = resolve(here, "../../test/fixtures/dedupe/vectors.json");
const pairs = loadPairs(opt("pairs") ?? PAIRS);

if (flag("embed-fixture")) {
  // (re)compute bge-m3 vectors of every fixture article via local Ollama and store them next to the pairs
  const emb = new OllamaEmbedder({ keepAlive: "5m" });
  const arts = new Map<string, LabelledPair["a"]>();
  for (const p of pairs) {
    arts.set(p.a.id, p.a);
    arts.set(p.b.id, p.b);
  }
  const list = [...arts.values()];
  const out: FixtureVectors = { model: emb.model, recipe: EMBED_RECIPE, dim: 0, items: {} };
  for (let i = 0; i < list.length; i += 16) {
    const chunk = list.slice(i, i + 16);
    const texts = chunk.map(embedTextOf);
    const vs = await emb.embed(texts);
    chunk.forEach((a, j) => {
      const v = vs[j] as Float32Array;
      out.dim = v.length;
      out.items[a.id] = { h: contentHash(emb.model, texts[j] as string), v: encodeF16(v).toString("base64") };
    });
    process.stdout.write(`\r${Math.min(i + 16, list.length)}/${list.length}`);
  }
  writeFileSync(VECTORS, JSON.stringify(out));
  console.log(`\nwrote ${VECTORS} (${list.length} vectors, dim ${out.dim}, ${emb.model})`);
  process.exit(0);
}

if (flag("embed-backfill")) {
  // embed every visible article of a DB copy (incremental: skips articles that already have a current vector)
  const dbPath = opt("db");
  if (!dbPath) throw new Error("--embed-backfill needs --db <copy-of-ada.db>");
  const h = createDb(resolve(dbPath));
  const emb = new OllamaEmbedder({ keepAlive: "5m" });
  const t0 = Date.now();
  const st = await backfillEmbeddings(h.sqlite, emb, {
    onProgress: (n) => process.stdout.write(`\rembedded ${n}`),
  });
  const ms = Date.now() - t0;
  console.log(
    `\nembedded=${st.embedded} failed=${st.failed} ${ms} ms (${Math.round((ms / Math.max(1, st.embedded)) * 1000) / 1000 || 0} ms per article)`,
  );
  h.close();
  process.exit(0);
}

if (flag("story-eval") || flag("story-fit")) {
  // Story-level merge model: out-of-fold precision / recall on the hand-labelled STORY pairs (see dedupe/story-eval.ts)
  runStoryEval({
    fixtureDir: resolve(here, "../../test/fixtures/dedupe"),
    pairs,
    articleVectors: loadFixtureVectors(VECTORS) ?? new Map(),
    cv: Number(opt("cv") ?? 5),
    iters: Number(opt("iters") ?? 8000),
    l2: Number(opt("l2") ?? 0.0005),
    ...(opt("lr") ? { lr: Number(opt("lr")) } : {}),
    list: flag("list"),
    noArt: flag("no-art"),
    fit: flag("story-fit"),
  });
  process.exit(0);
}

if (flag("story-judge-eval")) {
  const model = opt("judge-model") ?? process.env.DEDUPE_JUDGE_MODEL ?? "qwen3:8b";
  const cacheDir = resolve(here, "../../../../.tmp/story-dedupe");
  mkdirSync(cacheDir, { recursive: true });
  await runStoryJudgeEval({
    fixtureDir: resolve(here, "../../test/fixtures/dedupe"),
    pairs,
    articleVectors: loadFixtureVectors(VECTORS) ?? new Map(),
    cachePath: `${cacheDir}/judge-${model.replace(/[^a-z0-9.]+/gi, "_")}-${JUDGE_PROMPT_VERSION}.json`,
    client: flag("offline")
      ? { model, complete: async () => "{}" }
      : new OllamaJudge({ model, keepAlive: "2m" }),
    offline: flag("offline"),
    limit: Number(opt("limit") ?? 9999),
    lo: Number(opt("lo") ?? 0.6),
    hi: Number(opt("hi") ?? 0.95),
  });
  process.exit(0);
}

const vectors = flag("noemb") ? null : loadFixtureVectors(opt("vectors") ?? VECTORS);
const { docs, idf } = corpusOf(pairs, vectors);

interface Row {
  p: LabelledPair;
  prob: number;
  verdict: string;
  rule: string | null;
}
function score(w?: Weights): Row[] {
  return pairs.map((p) => {
    const d = decidePair(docs.get(p.a.id)!, docs.get(p.b.id)!, idf, w);
    return { p, prob: d.p, verdict: d.verdict, rule: d.rule };
  });
}

function metrics(rows: Row[], merged: (r: Row) => boolean) {
  const m = rows.filter(merged);
  const fp = m.filter((r) => r.p.label === "n").length;
  const tpS = m.filter((r) => r.p.label === "s").length;
  const tpD = m.filter((r) => r.p.label === "d").length;
  const sAll = rows.filter((r) => r.p.label === "s").length;
  const dAll = rows.filter((r) => r.p.label === "d").length;
  return {
    merged: m.length,
    fp,
    tpS,
    tpD,
    precision: m.length ? 1 - fp / m.length : 1,
    recallS: sAll ? tpS / sAll : 0,
    recallSD: sAll + dAll ? (tpS + tpD) / (sAll + dAll) : 0,
  };
}

const f3 = (x: number) => x.toFixed(3);
function print(title: string, m: ReturnType<typeof metrics>) {
  console.log(
    `${title}: merged=${m.merged} falseMerges=${m.fp} precision=${f3(m.precision)} recall(s)=${f3(m.recallS)} (${m.tpS}) recall(s+d)=${f3(m.recallSD)}`,
  );
}

const fitOpts = {
  iters: Number(opt("iters") ?? 6000),
  lr: Number(opt("lr") ?? 0.5),
  l2: Number(opt("l2") ?? 0.01),
};
const modelPairs = pairs.filter((p) => docs.get(p.a.id)!.lang === docs.get(p.b.id)!.lang);
const kfold = (k: number) => {
  // deterministic folds by pair index
  const out = new Map<number, number>();
  const prob = new Map<number, number>();
  for (let fold = 0; fold < k; fold++) {
    const train = modelPairs.filter((p) => p.label !== "d" && p.n % k !== fold);
    const w = fitLogistic(
      train.map((p) => ({
        x: vectorOf(decidePair(docs.get(p.a.id)!, docs.get(p.b.id)!, idf).f),
        y: p.label === "s" ? 1 : 0,
      })),
      fitOpts,
    );
    for (const p of pairs.filter((q) => q.n % k === fold)) {
      const d = decidePair(docs.get(p.a.id)!, docs.get(p.b.id)!, idf, w);
      prob.set(p.n, d.p);
      out.set(p.n, fold);
    }
  }
  return prob;
};

if (flag("suspects-only")) {
  // independent duplicate-story detector on an existing DB as it is stored (no re-clustering)
  const dbPath = opt("db");
  if (!dbPath) throw new Error("--suspects-only needs --db <copy-of-ada.db>");
  const h = createDb(resolve(dbPath));
  const newest = (h.sqlite.prepare("SELECT max(published_at) AS m FROM articles").get() as { m: string }).m;
  const since = new Date(Date.parse(newest) - 45 * 86_400_000).toISOString();
  const sp = findSuspectDuplicates(h.sqlite, { sinceIso: since });
  const st = h.sqlite.prepare("SELECT count(*) AS n FROM stories WHERE state = 'visible'").get() as {
    n: number;
  };
  console.log(`stored DB ${dbPath}: stories=${st.n} suspect duplicate story pairs=${sp.length}`);
  for (const x of sp.slice(0, Number(opt("suspects") ?? 0)))
    console.log(`SUSPECT [${x.why}] ${x.titleA} || ${x.titleB}`);
  h.close();
  process.exit(0);
}

if (flag("judge-eval")) {
  // Calibrate the LLM judge on the labelled borderline pairs. Probabilities are 5-fold out-of-fold (honest);
  // judge answers are cached on disk so a run can resume and be re-scored without re-asking.
  const model = opt("judge-model") ?? process.env.DEDUPE_JUDGE_MODEL ?? "qwen3:8b";
  const lo = Number(opt("lo") ?? JUDGE_BAND.lo);
  const hi = Number(opt("hi") ?? JUDGE_BAND.hi);
  const limit = Number(opt("limit") ?? 9999);
  const cacheDir = resolve(here, "../../../../.tmp/semantic-dedupe");
  mkdirSync(cacheDir, { recursive: true });
  const cachePath = `${cacheDir}/judge-${model.replace(/[^a-z0-9.]+/gi, "_")}-${JUDGE_PROMPT_VERSION}.json`;
  const cache: Record<string, { llm: string | null; reason: string; ms: number }> = existsSync(cachePath)
    ? JSON.parse(readFileSync(cachePath, "utf8"))
    : {};
  const oof = kfold(5);
  const client: JudgeClient = flag("offline")
    ? { model, complete: async () => "{}" }
    : new OllamaJudge({ model, keepAlive: "2m" });
  const decisions = new Map<number, ReturnType<typeof decidePair>>();
  const band = pairs
    .filter((p) => {
      const d = decidePair(docs.get(p.a.id)!, docs.get(p.b.id)!, idf, undefined);
      // the OOF probability replaces the in-sample one for same-language pairs
      const prob = d.rule === null || d.rule.endsWith("weak") ? (oof.get(p.n) ?? d.p) : d.p;
      const dd = { ...d, p: prob };
      decisions.set(p.n, dd);
      return isBorderline(dd) && prob >= lo && prob < hi;
    })
    .filter((p) => !opt("labels") || (opt("labels") as string).split(",").includes(p.label))
    .filter((p) => !opt("only") || (opt("only") as string).split(",").includes(String(p.n)))
    .slice(0, limit);
  console.log(
    `judge model ${model}; band [${lo},${hi}) holds ${band.length} labelled pairs (s=${band.filter((p) => p.label === "s").length} d=${band.filter((p) => p.label === "d").length} n=${band.filter((p) => p.label === "n").length})`,
  );
  let done = 0;
  for (const p of band) {
    const key = `${p.a.id}|${p.b.id}`;
    if (cache[key] || flag("offline")) continue;
    const [x, y] = p.a.at <= p.b.at ? [p.a, p.b] : [p.b, p.a];
    const side = (a: typeof p.a) => ({
      id: a.id,
      title: a.title,
      excerpt: a.excerpt,
      at: a.at,
      source: a.src,
    });
    const j = await judgePair(client, side(x), side(y), decisions.get(p.n)!);
    if (j.llm === null && j.reason.startsWith("error:")) {
      console.log(`  error on #${p.n}: ${j.reason}`);
      continue;
    }
    cache[key] = { llm: j.llm, reason: j.reason, ms: j.ms };
    if (++done % 10 === 0) {
      writeFileSync(cachePath, JSON.stringify(cache));
      process.stdout.write(`\r${done}/${band.length}`);
    }
  }
  writeFileSync(cachePath, JSON.stringify(cache));
  // score
  const rows = band
    .map((p) => {
      const c = cache[`${p.a.id}|${p.b.id}`];
      const d = decisions.get(p.n)!;
      const llm = (c?.llm ?? null) as "same" | "development" | "different" | null;
      const v = llm ? applyVetoes(llm, d) : { final: "different" as const, vetoed: "no-answer" };
      return { p, d, llm, final: v.final, vetoed: v.vetoed, reason: c?.reason ?? "" };
    })
    .filter((r) => r.llm !== null || flag("offline") === false);
  const msAvg = Math.round(
    Object.values(cache).reduce((a, c) => a + c.ms, 0) / Math.max(1, Object.keys(cache).length),
  );
  const pos = (v: string) => v === "same" || v === "development";
  const tally = (pred: (r: (typeof rows)[number]) => boolean) => {
    const sel = rows.filter(pred);
    return {
      n: sel.length,
      s: sel.filter((r) => r.p.label === "s").length,
      d: sel.filter((r) => r.p.label === "d").length,
      nn: sel.filter((r) => r.p.label === "n").length,
    };
  };
  console.log(
    `\njudge raw (before vetoes): said same/development on ${JSON.stringify(tally((r) => r.llm !== null && pos(r.llm)))}; said different on ${JSON.stringify(tally((r) => r.llm === "different"))}`,
  );
  console.log(
    `judge after vetoes:        merged ${JSON.stringify(tally((r) => pos(r.final)))}   (avg ${msAvg} ms per call)`,
  );
  console.log(
    `band s=${band.filter((p) => p.label === "s").length}: judge+vetoes recovers ${tally((r) => pos(r.final)).s}; false merges (label n) ${tally((r) => pos(r.final)).nn}`,
  );
  // combined effect on the whole labelled set (model merges at p>=0.7 + judged band upgrades)
  const all = pairs.map((p) => ({ p, prob: decisions.get(p.n)?.p ?? oof.get(p.n) ?? 0 }));
  const judged = new Map(rows.map((r) => [r.p.n, r]));
  const sAll = pairs.filter((p) => p.label === "s").length;
  const eff = (upgrade: boolean, veto: boolean) => {
    let merged = 0;
    let fp = 0;
    let tp = 0;
    for (const { p } of all) {
      const d = decisions.get(p.n) ?? decidePair(docs.get(p.a.id)!, docs.get(p.b.id)!, idf, undefined);
      const soft = d.rule === null || d.rule.endsWith("weak");
      const prob = soft ? (oof.get(p.n) ?? d.p) : d.p;
      let same = soft ? prob >= DEDUPE_PARAMS.same : d.verdict === "same";
      const j = judged.get(p.n);
      if (j) {
        if (upgrade && !same && pos(j.final)) same = true;
        if (veto && same && prob < hi && j.final === "different") same = false;
      }
      if (!same) continue;
      merged++;
      if (p.label === "n") fp++;
      if (p.label === "s") tp++;
    }
    return `merged=${merged} FM=${fp} precision=${(1 - fp / Math.max(1, merged)).toFixed(3)} recall(s)=${(tp / sAll).toFixed(3)} (${tp}/${sAll})`;
  };
  console.log(`model only            : ${eff(false, false)}`);
  console.log(`model + judge upgrade : ${eff(true, false)}`);
  console.log(`model + upgrade + veto: ${eff(true, true)}`);
  if (flag("dump")) {
    writeFileSync(
      `${cacheDir}/judge-rows.tsv`,
      rows
        .map((r) =>
          [
            r.p.n,
            r.p.label,
            r.llm,
            r.final,
            r.vetoed ?? "",
            r.d.p.toFixed(3),
            r.d.f.embCos?.toFixed(3) ?? "",
            r.d.f.cosT.toFixed(2),
            r.d.f.entShared,
            r.d.f.entConfW.toFixed(2),
            r.d.f.numConf ? 1 : 0,
            r.d.f.placeConf ? 1 : 0,
            r.d.f.dtHours.toFixed(1),
          ].join("\t"),
        )
        .join("\n"),
    );
  }
  if (flag("list")) {
    for (const r of rows) {
      if (pos(r.final) && r.p.label === "n")
        console.log(
          `JUDGE FALSE MERGE #${r.p.n} p=${r.d.p.toFixed(2)} ${r.llm}: ${r.reason}\n  A ${r.p.a.title}\n  B ${r.p.b.title}`,
        );
    }
    for (const r of rows) {
      if (!pos(r.final) && r.p.label === "s")
        console.log(
          `JUDGE MISSED #${r.p.n} p=${r.d.p.toFixed(2)} llm=${r.llm} veto=${r.vetoed}: ${r.reason}\n  A ${r.p.a.title}\n  B ${r.p.b.title}`,
        );
    }
  }
  process.exit(0);
}

if (flag("fit")) {
  const k = Number(opt("cv") ?? 5);
  const oof = kfold(k);
  const rows = pairs.map((p) => ({ p, prob: oof.get(p.n) ?? 0, verdict: "", rule: null }) as Row);
  console.log(`--- ${k}-fold cross-validated (out-of-fold) merge metrics by threshold ---`);
  for (const th of [0.5, 0.7, 0.8, 0.9, 0.95, 0.97, 0.99])
    print(
      `  p>=${th}`,
      metrics(rows, (r) => r.prob >= th),
    );
  const topN = rows
    .filter((r) => r.p.label === "n")
    .sort((a, b) => b.prob - a.prob)
    .slice(0, 6);
  console.log(
    `  highest out-of-fold p among label n: ${topN.map((r) => `${f3(r.prob)}(#${r.p.n})`).join(" ")}`,
  );
  const train = modelPairs.filter((p) => p.label !== "d");
  const w = fitLogistic(
    train.map((p) => ({
      x: vectorOf(decidePair(docs.get(p.a.id)!, docs.get(p.b.id)!, idf).f),
      y: p.label === "s" ? 1 : 0,
    })),
    fitOpts,
  );
  console.log("--- full-set weights ---");
  console.log(
    JSON.stringify(
      Object.fromEntries(Object.entries(w).map(([a, b]) => [a, Math.round(b * 100) / 100])),
      null,
      2,
    ),
  );
  process.exit(0);
}

if (flag("replay")) {
  // End-to-end: run the real clustering engine and judge the labelled pairs by "ended up in the same story".
  const dbPath = opt("db");
  const h = dbPath
    ? prepareReplayDb(dbPath, resolve(opt("out") ?? `${dirname(dbPath)}/replay-${Date.now()}.db`))
    : await createTestDb();
  if (!dbPath) loadFixtureArticles(h, pairs);
  const judgeModel = opt("judge-model") ?? process.env.DEDUPE_JUDGE_MODEL ?? "qwen3:8b";
  const jr = flag("judge")
    ? await runReplayJudged(h, new OllamaJudge({ model: judgeModel, keepAlive: "2m" }), {
        cap: Number(opt("cap") ?? 300),
      })
    : null;
  let r = jr ?? runReplay(h, flag("noemb") ? { embedModel: null } : {});
  if (flag("story-pass")) {
    const before = { stories: r.stories, suspects: r.suspects.length };
    const sj = flag("story-judge")
      ? new OllamaJudge({
          model: opt("judge-model") ?? process.env.DEDUPE_JUDGE_MODEL ?? "qwen3:8b",
          keepAlive: "2m",
        })
      : null;
    const sp = await runStoryPassReplay(h, {
      stepH: Number(opt("step") ?? 6),
      judge: sj,
      judgeCap: Number(opt("story-judge-cap") ?? 0),
    });
    r = summarize(h, r.ms);
    console.log(
      `story pass: ${sp.passes} passes, ${sp.ms} ms, merged ${sp.merged} (judge ${sp.judgeMerged}; judged ${sp.judged}, borderline seen ${sp.borderline}); stories ${before.stories} -> ${r.stories}, suspects ${before.suspects} -> ${r.suspects.length}; vetoes ${JSON.stringify(sp.vetoed)}`,
    );
    if (opt("pairs-out"))
      writeFileSync(
        resolve(opt("pairs-out") as string),
        JSON.stringify(sp.pairs.map((x) => ({ ...x, via: x.via }))),
      );
  }
  if (jr)
    console.log(
      `judge ${judgeModel}: borderline pairs=${jr.borderline} judged=${jr.judged} (cap ${opt("cap") ?? 300}) linked same=${jr.linked.same} development=${jr.linked.development} judge time ${Math.round(jr.judgeMs / 1000)} s`,
    );
  const rr: Row[] = pairs.map((p) => {
    const sa = r.storyOf.get(p.a.id);
    const sb = r.storyOf.get(p.b.id);
    return { p, prob: sa && sa === sb ? 1 : 0, verdict: sa && sa === sb ? "same" : "different", rule: null };
  });
  console.log(
    `replay ${dbPath ? `of ${dbPath}` : "of the fixture articles"}: articles=${r.articles} stories=${r.stories} multiSource=${r.multiSource} ${r.ms} ms (${r.msPer1000} ms per 1000 articles) biggest=${r.biggest.join(",")}`,
  );
  console.log(`suspect duplicate story pairs (independent detector): ${r.suspects.length}`);
  print(
    "engine (clustered)",
    metrics(rr, (x) => x.verdict === "same"),
  );
  if (flag("list")) {
    for (const x of rr)
      if (x.verdict === "same" && x.p.label === "n")
        console.log(`FALSE MERGE #${x.p.n}\n  A ${x.p.a.title}\n  B ${x.p.b.title}`);
    for (const x of rr)
      if (x.verdict !== "same" && x.p.label === "s")
        console.log(`MISSED #${x.p.n} [${x.p.kind}]\n  A ${x.p.a.title}\n  B ${x.p.b.title}`);
    for (const sp of r.suspects.slice(0, Number(opt("suspects") ?? 0)))
      console.log(`SUSPECT [${sp.why}] ${sp.titleA} || ${sp.titleB}`);
  }
  h.close();
  process.exit(0);
}

const rows = score();
console.log(
  `pairs=${pairs.length} (s=${pairs.filter((p) => p.label === "s").length} d=${pairs.filter((p) => p.label === "d").length} n=${pairs.filter((p) => p.label === "n").length}); thresholds same>=${DEDUPE_PARAMS.same} related>=${DEDUPE_PARAMS.related}`,
);
print(
  "OLD algorithm (full-corpus replay, from fixture)",
  metrics(rows, (r) => r.p.baseSame),
);
print(
  "pair model: same",
  metrics(rows, (r) => r.verdict === "same"),
);
print(
  "pair model: same|related",
  metrics(rows, (r) => r.verdict !== "different"),
);
if (flag("list")) {
  for (const r of rows) {
    if (r.verdict === "same" && r.p.label === "n")
      console.log(`FALSE MERGE p=${f3(r.prob)} #${r.p.n}\n  A ${r.p.a.title}\n  B ${r.p.b.title}`);
  }
  for (const r of rows) {
    if (r.verdict !== "same" && r.p.label === "s")
      console.log(`MISSED p=${f3(r.prob)} #${r.p.n} [${r.p.kind}]\n  A ${r.p.a.title}\n  B ${r.p.b.title}`);
  }
}
