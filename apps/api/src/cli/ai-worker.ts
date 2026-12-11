import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadConfig } from "../config";
import { createDb } from "../db";
import { systemClock } from "../lib/time";
import { busyMsLastHour, runBacklog } from "../modules/ai/backlog";
import { makeFocus, makeSimilarity } from "../modules/ai/coherence";
import { generateWithGates } from "../modules/ai/generate";
import { LocalProvider } from "../modules/ai/local";
import type { AiDeps } from "../modules/ai/types";
import type { WorkUnit } from "../modules/ai/work";

/**
 * AI worker: heavy inference on any machine that can reach a model server (Ollama, LM Studio, llama.cpp, vLLM).
 *
 *   # A) same machine as the database (offline copy or a stopped server):
 *   ADA_DB_PATH=./apps/api/data/ada.db pnpm --filter @ada/api ai:worker --minutes 30
 *
 *   # B) remote: pull pending stories from a running Ada API, write enrichments back (gates run again server-side):
 *   ADA_ADMIN_TOKEN=... pnpm --filter @ada/api ai:worker --api https://api.example.com --loop
 *
 * Flags: --limit N (stop after N stories) --minutes M (time box, default 60) --batch K (remote units per pull, 5)
 *        --loop (remote: keep polling when the queue is empty) --out stats.json
 * Model and server come from ADA_LLM_* (ADA_LLM_BASE_URL / ADA_LLM_MODEL / ADA_LLM_API ...). Resumable: stories
 * with an up-to-date result are skipped, so stopping and restarting is always safe.
 */
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string, d?: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const minutes = Number(opt("minutes", "60"));
const limit = opt("limit") ? Number(opt("limit")) : undefined;
const apiUrl = opt("api");
const outFile = opt("out");
const loaded = loadConfig();
// a dedicated worker may use the whole hour (the 45-minute default protects a shared web server, not a worker box)
const config = {
  ...loaded,
  ADA_LLM_PROVIDER: "local" as const,
  NODE_ENV: "development" as const,
  ADA_LLM_HOURLY_BUDGET_SEC: process.env.ADA_LLM_HOURLY_BUDGET_SEC ? loaded.ADA_LLM_HOURLY_BUDGET_SEC : 3600,
};
const log = (m: string) => console.log(`[ai-worker ${new Date().toISOString().slice(11, 19)}] ${m}`);
const ac = new AbortController();
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => ac.abort());

async function localMode(): Promise<Record<string, unknown>> {
  const path = process.env.ADA_DB_PATH ?? opt("db");
  if (!path) throw new Error("ADA_DB_PATH (or --db) is required in local mode");
  const db = createDb(path);
  const deps: AiDeps = {
    db,
    config,
    clock: systemClock,
    log: {
      info: () => undefined,
      warn: (...a) => log(`warn ${JSON.stringify(a)}`),
      error: (...a) => log(`error ${JSON.stringify(a)}`),
    },
  };
  const t0 = Date.now();
  const total = { processed: 0, ok: 0, extractive: 0 };
  let stopped = "empty";
  while (Date.now() - t0 < minutes * 60_000 && !ac.signal.aborted) {
    const r = await runBacklog(deps, {
      maxMs: Math.min(5 * 60_000, minutes * 60_000 - (Date.now() - t0)),
      ...(limit !== undefined ? { maxStories: limit - total.processed } : {}),
      signal: ac.signal,
    });
    total.processed += r.processed;
    total.ok += r.ok;
    total.extractive += r.extractive;
    stopped = r.stopped;
    log(`${total.processed} done (${total.ok} ok, ${total.extractive} extractive) stopped=${r.stopped}`);
    if (r.stopped !== "deadline") break;
    if (limit !== undefined && total.processed >= limit) break;
  }
  return {
    mode: "local-db",
    ...total,
    stopped,
    seconds: Math.round((Date.now() - t0) / 1000),
    busyMinutesLastHour: busyMsLastHour(deps) / 60_000,
  };
}

async function remoteMode(base: string): Promise<Record<string, unknown>> {
  const remoteFocus = makeFocus({ config } as unknown as AiDeps);
  const remoteSimilarity = makeSimilarity({ config } as unknown as AiDeps);
  const token = process.env.ADA_ADMIN_TOKEN;
  if (!token) throw new Error("ADA_ADMIN_TOKEN is required for --api mode");
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const provider = new LocalProvider({
    baseUrl: config.ADA_LLM_BASE_URL,
    api: config.ADA_LLM_API,
    model: config.ADA_LLM_MODEL,
    fastModel: config.ADA_LLM_MODEL_FAST,
    apiKey: config.ADA_LLM_API_KEY,
    timeoutMs: config.ADA_LLM_TIMEOUT_MS,
    retries: config.ADA_LLM_RETRIES,
    temperature: config.ADA_LLM_TEMPERATURE,
    keepAlive: config.ADA_LLM_KEEP_ALIVE,
    verify: "off", // the claim pass in generateWithGates does the checking
  });
  const h = await provider.health();
  if (!h.ok || !h.hasModel)
    throw new Error(`model server not ready: ${h.error ?? `model ${config.ADA_LLM_MODEL} missing`}`);
  const t0 = Date.now();
  const stats = { processed: 0, recorded: 0, stale: 0, ok: 0, extractive: 0, settledByServer: 0 };
  const batch = Number(opt("batch", "5"));
  while (Date.now() - t0 < minutes * 60_000 && !ac.signal.aborted) {
    if (limit !== undefined && stats.processed >= limit) break;
    const res = await fetch(`${base}/v1/admin/ai/work?limit=${batch}`, { headers });
    if (!res.ok) throw new Error(`work: HTTP ${res.status}`);
    const w = (await res.json()) as { units: WorkUnit[]; settledLocally: number; pending: number };
    stats.settledByServer += w.settledLocally;
    if (w.units.length === 0) {
      if (!flag("loop")) break;
      await new Promise((r) => setTimeout(r, 30_000));
      continue;
    }
    for (const u of w.units) {
      if (ac.signal.aborted || Date.now() - t0 >= minutes * 60_000) break;
      const g = await generateWithGates({
        call: (req) => provider.complete(req),
        kind: "story",
        items: u.items.map((i) => ({
          ...i,
          aiAllowed: true,
          excerptAllowed: true,
          sensitiveClass: null,
          electionPolitical: false,
        })),
        originalTitle: u.originalTitle,
        leadShortId: u.leadShortId,
        sensitive: u.sensitive,
        terms: u.terms,
        priority: u.priority,
        salvage: true,
        focus: remoteFocus,
        similarity: remoteSimilarity,
        why: config.ADA_LLM_WHY,
        verify: config.ADA_LLM_VERIFY,
        maxMs: config.ADA_LLM_STORY_BUDGET_SEC * 1000,
      });
      stats.processed++;
      const res0 = g.kind === "ok" ? g.res : g.kind === "gate" ? g.res : undefined;
      if (!res0) {
        log(`${u.shortId}: ${g.kind} (no output), skipped`);
        continue;
      }
      const sub = await fetch(`${base}/v1/admin/ai/submit`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          storyId: u.storyId,
          hash: u.hash,
          model: res0.model,
          // the finished output (after repair / salvage), not the raw model JSON: the server re-gates exactly this
          data: g.kind === "ok" ? g.out : res0.data,
          usage: { tokensIn: res0.usage.tokensIn, tokensOut: res0.usage.tokensOut },
          latencyMs: g.info.results.reduce((a, r) => a + r.latencyMs, 0),
        }),
      });
      const j = (await sub.json()) as { status: string; state?: string };
      if (j.status === "stale") stats.stale++;
      else {
        stats.recorded++;
        if (j.state === "ok") stats.ok++;
        else stats.extractive++;
      }
      log(`${u.shortId}: ${g.kind} -> ${j.status}${j.state ? `/${j.state}` : ""} (${stats.processed} done)`);
    }
  }
  return { mode: "remote", ...stats, seconds: Math.round((Date.now() - t0) / 1000) };
}

const result = apiUrl ? await remoteMode(apiUrl.replace(/\/+$/u, "")) : await localMode();
log(JSON.stringify(result));
if (outFile) {
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(result, null, 1));
}
process.exit(0);
