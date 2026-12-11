import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { foldTr } from "@ada/shared";
import { loadConfig } from "../config";
import { createDb } from "../db";
import { systemClock } from "../lib/time";
import { makeFocus, makeSimilarity } from "../modules/ai/coherence";
import { generateWithGates } from "../modules/ai/generate";
import { LocalProvider } from "../modules/ai/local";
import { prepareStoryUnit } from "../modules/ai/pipeline";
import { foldedTokens, wordCount } from "../modules/ai/text";
import type { AiDeps, StoryGen } from "../modules/ai/types";
import { loadContestedTerms } from "../modules/content/terms";

/**
 * Model benchmark on REAL clusters (no network except the local model server):
 *
 *   ADA_DB_PATH=.tmp/local-ai/bench.db pnpm --filter @ada/api ai:bench --models qwen3:8b,gemma3:12b --n 40 --out .tmp/local-ai/bench/run1
 *
 * Samples N stories that pass the pre-LLM gates (stratified by region, single vs multi source, category; seeded and
 * saved to <out>/sample.json so every model sees identical input), runs the production generator (generateWithGates:
 * same prompts, same gates G5-G9, one regeneration) per model and writes results.json plus a readable
 * outputs-<model>.md next to the sources for manual grading. Never writes to the database.
 */
const args = process.argv.slice(2);
const opt = (n: string, d?: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const dbPath = opt("db") ?? process.env.ADA_DB_PATH;
if (!dbPath) {
  console.error("ADA_DB_PATH (a COPY of a real corpus) or --db is required");
  process.exit(1);
}
const models = (opt("models") ?? "qwen3:8b").split(",").map((s) => s.trim());
const N = Number(opt("n", "40"));
const out = resolve(opt("out") ?? ".tmp/local-ai/bench/run");
const verify = (opt("verify") ?? "why") as "off" | "why" | "all";
const baseUrl = opt("base-url") ?? process.env.ADA_LLM_BASE_URL ?? "http://127.0.0.1:11434";
const api = (opt("api") ?? "ollama") as "ollama" | "openai";
const seed = opt("seed") ?? "ada-bench-1";
mkdirSync(out, { recursive: true });

const handle = createDb(dbPath);
const deps: AiDeps = {
  db: handle,
  config: { ...loadConfig(), NODE_ENV: "development" as const },
  clock: systemClock,
  log: { info() {}, warn() {}, error() {} },
};
const terms = loadContestedTerms();
const focus = makeFocus(deps);
const similarity = makeSimilarity(deps); // topic focus (bge-m3 via the same Ollama); --no-focus switches it off
const noFocus = args.includes("--no-focus");
const excludeFile = opt("exclude");
const excluded = new Set<string>(
  excludeFile && existsSync(excludeFile) ? (JSON.parse(readFileSync(excludeFile, "utf8")) as string[]) : [],
);

interface Cand {
  id: string;
  shortId: string;
  region: string;
  category: string;
  sources: number;
  lang: string;
}
const rnd = (id: string) => createHash("sha1").update(`${seed}:${id}`).digest().readUInt32BE(0);

function sample(): Cand[] {
  const f = join(out, "sample.json");
  if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8")) as Cand[];
  const rows = handle.sqlite
    .prepare(
      `SELECT s.id, s.short_id AS shortId, s.region, s.category, s.source_count AS sources,
              (SELECT a.lang FROM articles a WHERE a.id = s.lead_article_id) AS lang
       FROM stories s WHERE s.state = 'visible' AND s.ai_blocked = 0
       ORDER BY s.last_published_at DESC LIMIT 4000`,
    )
    .all() as Cand[];
  const pools = new Map<string, Cand[]>();
  for (const r of rows) {
    if (excluded.has(r.shortId)) continue;
    const u = prepareStoryUnit(deps, r.id);
    if (!u || u.pre) continue;
    const key = `${r.region}:${r.sources >= 2 ? "multi" : "single"}`;
    const l = pools.get(key) ?? [];
    l.push({ ...r, lang: r.lang ?? "tr" });
    pools.set(key, l);
  }
  // quotas: half multi-source, half single; spread over regions (kktc heavy) and categories
  const quota: Record<string, number> = {};
  const share = {
    "kktc:multi": 0.2,
    "tr:multi": 0.15,
    "world:multi": 0.15,
    "kktc:single": 0.2,
    "tr:single": 0.15,
    "world:single": 0.15,
  };
  for (const [k, v] of Object.entries(share)) quota[k] = Math.round(N * v);
  const picked: Cand[] = [];
  for (const [key, q] of Object.entries(quota)) {
    const pool = (pools.get(key) ?? []).sort((a, b) => rnd(a.id) - rnd(b.id));
    const byCat = new Map<string, Cand[]>();
    for (const c of pool) byCat.set(c.category, [...(byCat.get(c.category) ?? []), c]);
    const cats = [...byCat.keys()].sort();
    let i = 0;
    const chosen: Cand[] = [];
    while (chosen.length < q && chosen.length < pool.length) {
      const c = byCat.get(cats[i % cats.length] as string)?.shift();
      if (c) chosen.push(c);
      i++;
      if (i > pool.length * 3) break;
    }
    picked.push(...chosen);
  }
  writeFileSync(f, JSON.stringify(picked, null, 1));
  return picked;
}

const cands = sample();
console.log(
  `sample: ${cands.length} stories`,
  JSON.stringify(
    Object.fromEntries(
      [...new Set(cands.map((c) => `${c.region}:${c.sources >= 2 ? "multi" : "single"}`))].map((k) => [
        k,
        cands.filter((c) => `${c.region}:${c.sources >= 2 ? "multi" : "single"}` === k).length,
      ]),
    ),
  ),
);

const trRatio = (t: string) => {
  const toks = foldedTokens(t);
  const tr = toks.filter((x) =>
    /^(ve|ile|bir|bu|icin|gore|olarak|daha|ancak|kadar|sonra|tarafindan|bildirdi|aciklad|duyurdu|etti|oldu)$/u.test(
      x,
    ),
  ).length;
  return toks.length ? Math.round((tr / toks.length) * 1000) / 1000 : 0;
};

interface Rec {
  model: string;
  shortId: string;
  region: string;
  category: string;
  sources: number;
  lang: string;
  status: "ok" | "gate" | "error" | "provider";
  attempts: number;
  repairs?: number;
  salvaged?: string[];
  focusDropped?: number;
  firstFailed: string[];
  failed: string[];
  details: string[];
  calls: number;
  latencyMs: number;
  tokensOut: number;
  tokPerSec: number | null;
  verifyDroppedWhy: boolean;
  claimsDropped: string[];
  entailCalls: number;
  promptMs: number;
  genMs: number;
  summaryWords: number;
  synthesisWords: number;
  hasWhy: boolean;
  trRatio: number;
  groundingScore: number | null;
  output: StoryGen | null;
  input: { source: string; title: string; excerpt: string }[];
  error?: string;
}

const all: Rec[] = [];
for (const model of models) {
  const f = join(out, `results-${model.replace(/[:/]/gu, "_")}.json`);
  const prior: Rec[] = existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Rec[]) : [];
  const done = new Map(prior.map((r) => [r.shortId, r]));
  const provider = new LocalProvider({
    baseUrl,
    api,
    model,
    timeoutMs: 240_000,
    retries: 1,
    temperature: Number(opt("temp", "0.2")),
    keepAlive: "10m",
    verify: "off", // checking happens in the claim pass (generateWithGates `verify`)
  });
  const h = await provider.health();
  if (!h.ok || !h.hasModel) {
    console.error(`model ${model} not available at ${baseUrl}: ${h.error ?? "not pulled"}`);
    continue;
  }
  console.log(`\n== ${model} (verify=${verify})`);
  for (const c of cands) {
    const prev = done.get(c.shortId);
    if (prev) {
      all.push(prev);
      continue;
    }
    const u = prepareStoryUnit(deps, c.id);
    if (!u) continue;
    const t0 = Date.now();
    const g = await generateWithGates({
      call: (req) => provider.complete(req),
      kind: "story",
      items: u.kept,
      originalTitle: u.originalTitle,
      leadShortId: u.leadShortId,
      sensitive: u.sensitive,
      terms,
      priority: "normal",
      salvage: true,
      focus: noFocus ? undefined : focus,
      similarity: noFocus ? undefined : similarity,
      why: opt("why") ? opt("why") !== "false" : deps.config.ADA_LLM_WHY,
      verify,
      maxMs: deps.config.ADA_LLM_STORY_BUDGET_SEC * 1000,
    });
    const ms = g.info.results.reduce((a, r) => a + r.latencyMs, 0) || Date.now() - t0;
    const tokOut = g.info.results.reduce((a, r) => a + r.usage.tokensOut, 0);
    const genMs = g.info.results.reduce((a, r) => a + (r.meta?.genMs ?? 0), 0);
    const outp =
      g.kind === "ok"
        ? (g.out as StoryGen)
        : ((g.kind === "gate" ? (g.res?.data as StoryGen) : null) ?? null);
    const rec: Rec = {
      model,
      shortId: c.shortId,
      region: c.region,
      category: c.category,
      sources: c.sources,
      lang: c.lang,
      status: g.kind,
      attempts: g.info.attempts,
      repairs: g.info.repairs,
      salvaged: g.info.salvaged,
      focusDropped: g.info.focusDropped,
      firstFailed: g.info.firstFailed,
      failed: g.kind === "gate" ? g.failed : [],
      details: g.kind === "gate" ? g.details.slice(0, 6) : g.info.firstDetails.slice(0, 6),
      calls: g.info.results.reduce((a, r) => a + (r.meta?.calls ?? 1), 0),
      latencyMs: ms,
      tokensOut: tokOut,
      tokPerSec: genMs > 0 ? Math.round((tokOut / genMs) * 10_000) / 10 : null,
      verifyDroppedWhy: g.info.results.some((r) => r.meta?.verify?.droppedWhy),
      claimsDropped: g.info.claimsDropped,
      entailCalls: g.info.results.filter(
        (r) =>
          (r.data as { results?: unknown }).results !== undefined && !(r.data as { texts?: unknown }).texts,
      ).length,
      promptMs: g.info.results.reduce((a, r) => a + (r.meta?.promptMs ?? 0), 0),
      genMs,
      summaryWords: outp ? wordCount(outp.summary) : 0,
      synthesisWords: outp?.synthesis ? wordCount(outp.synthesis) : 0,
      hasWhy: !!outp?.why,
      trRatio: outp ? trRatio(`${outp.summary} ${outp.why ?? ""}`) : 0,
      groundingScore: g.kind === "ok" ? g.report.groundingScore : null,
      output: outp,
      input: u.kept.map((i) => ({ source: i.sourceName, title: i.title, excerpt: i.excerpt })),
      ...(g.kind === "error" ? { error: g.err.message } : {}),
    };
    all.push(rec);
    prior.push(rec);
    writeFileSync(f, JSON.stringify(prior, null, 1));
    console.log(
      `${c.shortId} ${c.region}/${c.sources}src ${rec.status.padEnd(5)} try=${rec.attempts}${rec.repairs ? ` rep=${rec.repairs}` : ""}${rec.salvaged?.length ? ` drop=${rec.salvaged.join("+")}` : ""}${rec.focusDropped ? ` focus-=${rec.focusDropped}` : ""} ${(ms / 1000).toFixed(1)}s ${rec.tokPerSec ?? "-"}t/s ${rec.failed.join(",") || rec.firstFailed.join(",")}`,
    );
  }
  // free memory for the next model
  await fetch(`${baseUrl}/api/generate`, {
    method: "POST",
    body: JSON.stringify({ model, keep_alive: 0 }),
  }).catch(() => undefined);
}

// ------------------------------------------------------------------ report
const median = (a: number[]) =>
  a.length ? ([...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] as number) : 0;
const lines: string[] = [];
lines.push(
  "| model | n | pass (final) | pass (1st try) | avg s/story | median s | tok/s | stories/h | why % (multi) | why % (all) | claims dropped / story | model calls / story | summary words | tr-ratio |",
);
lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const model of models) {
  const rs = all.filter((r) => r.model === model);
  if (!rs.length) continue;
  const ok = rs.filter((r) => r.status === "ok").length;
  const first = rs.filter((r) => r.status === "ok" && r.attempts === 1).length;
  const avg = rs.reduce((a, r) => a + r.latencyMs, 0) / rs.length / 1000;
  const tps = rs.map((r) => r.tokPerSec ?? 0).filter(Boolean);
  const multi = rs.filter((r) => r.sources >= 2);
  lines.push(
    `| ${model} | ${rs.length} | ${((ok / rs.length) * 100).toFixed(0)}% | ${((first / rs.length) * 100).toFixed(0)}% | ${avg.toFixed(1)} | ${(median(rs.map((r) => r.latencyMs)) / 1000).toFixed(1)} | ${(tps.reduce((a, b) => a + b, 0) / Math.max(1, tps.length)).toFixed(1)} | ${Math.round(3600 / avg)} | ${multi.length ? ((multi.filter((r) => r.hasWhy).length / multi.length) * 100).toFixed(0) : "-"}% | ${((rs.filter((r) => r.hasWhy).length / rs.length) * 100).toFixed(0)}% | ${(rs.reduce((a, r) => a + (r.claimsDropped?.length ?? 0), 0) / rs.length).toFixed(2)} | ${(rs.reduce((a, r) => a + r.calls, 0) / rs.length).toFixed(1)} | ${(rs.reduce((a, r) => a + r.summaryWords, 0) / rs.length).toFixed(0)} | ${(rs.reduce((a, r) => a + r.trRatio, 0) / rs.length).toFixed(2)} |`,
  );
}
lines.push(
  "",
  "| model | clean 1st attempt | repaired | partial (parts dropped) | regenerated | extractive fallback |",
  "|---|---|---|---|---|---|",
);
for (const model of models) {
  const rs = all.filter((r) => r.model === model);
  if (!rs.length) continue;
  const ok = rs.filter((r) => r.status === "ok");
  const drop = (r: Rec) => (r.salvaged?.length ?? 0) > 0;
  const n = (f: (r: Rec) => boolean) =>
    `${rs.filter(f).length} (${((rs.filter(f).length / rs.length) * 100).toFixed(0)}%)`;
  lines.push(
    `| ${model} | ${n((r) => r.status === "ok" && r.attempts === 1 && !r.repairs && !drop(r))} | ${n((r) => r.status === "ok" && r.attempts === 1 && !!r.repairs && !drop(r))} | ${n((r) => r.status === "ok" && drop(r))} | ${n((r) => r.status === "ok" && r.attempts > 1 && !drop(r))} | ${n((r) => r.status !== "ok")} |`,
  );
  void ok;
}
const gateCount = new Map<string, number>();
for (const r of all)
  for (const g of r.status === "ok" ? r.firstFailed : r.failed)
    gateCount.set(`${r.model} ${g}`, (gateCount.get(`${r.model} ${g}`) ?? 0) + 1);
lines.push(
  "",
  "gate failures (first attempt for ok runs, final for failed): " +
    ([...gateCount].map(([k, v]) => `${k}=${v}`).join(", ") || "none"),
);
writeFileSync(join(out, "summary.md"), lines.join("\n"));
console.log(`\n${lines.join("\n")}`);

for (const model of models) {
  const rs = all.filter((r) => r.model === model);
  const md = rs
    .map((r) => {
      const o = r.output;
      return [
        `### ${r.shortId} [${r.region}/${r.category}/${r.sources} src/${r.lang}] ${r.status} try=${r.attempts}${r.repairs ? ` repaired=${r.repairs}` : ""}${r.salvaged?.length ? ` dropped=${r.salvaged.join("+")}` : ""} ${r.failed.concat(r.firstFailed).join(",")}`,
        ...r.input.slice(0, 10).map((i) => `- SRC ${i.source}: ${i.title} | ${i.excerpt}`),
        o
          ? [
              `- H: ${o.headline ?? "(null)"}`,
              `- S: ${o.summary}`,
              `- W: ${o.why ?? "(null)"}`,
              ...o.keyPoints.map((k) => `- K: ${k.text}`),
              `- T: ${JSON.stringify(o.tags ?? null)}`,
              o.synthesis ? `- SYN: ${o.synthesis}` : "",
            ].join("\n")
          : `- (no output) ${r.error ?? ""}`,
        r.details.length ? `- details: ${r.details.join(" ; ")}` : "",
        r.claimsDropped?.length ? `- claims dropped: ${r.claimsDropped.join(" ; ")}` : "",
        "",
      ].join("\n");
    })
    .join("\n");
  writeFileSync(join(out, `outputs-${model.replace(/[:/]/gu, "_")}.md`), md);
}
void foldTr;
