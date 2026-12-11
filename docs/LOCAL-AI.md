# Ada local AI: free, key-less, Claude-optional

Status: written 2026-12-06 by the local-ai workstream. Measured numbers are in sections 2 to 4; every figure there comes from a run on this
machine (Apple M4, 16 GB) on real clusters from the corpus copy `.tmp/local-ai/bench.db`.

## 1. What it is

Ada's AI text pipeline (headline neutralization, 2-3 sentence summary, key points, "why it matters", category/topic/entity tags and a multi-source
synthesis) now runs on a **free local model** (Ollama) with no API key and no owner action. Claude stays an optional upgrade.

```
story -> G1 source -> G2 topic -> G3 election -> G4 evidence -> prompt (few-shot, schema) -> local model
      -> checker pass (why) -> G5 grounding (+numbers in words, causes, quotes) -> G6 overlap -> G7 size -> G8 neutrality
      -> G9 attribution -> language + repetition gates -> [fail: regenerate once with the failure named] -> [fail again: extractive text]
```

| piece | file |
|---|---|
| provider over Ollama native API or any OpenAI-compatible server | `apps/api/src/modules/ai/local.ts` |
| queue (priority + concurrency), circuit breaker, stats, pause | `apps/api/src/modules/ai/runtime.ts` |
| provider selection (`auto`) | `apps/api/src/modules/ai/select.ts` |
| prompts for small models (few-shot, schemas, checker) | `apps/api/src/modules/ai/prompts-local.ts` |
| generator + gates used by pipeline, worker and bench | `apps/api/src/modules/ai/generate.ts`, `gates.ts` |
| backlog (breaking first, hourly time budget), admin status | `apps/api/src/modules/ai/backlog.ts` |
| remote worker protocol | `apps/api/src/modules/ai/work.ts`, `admin-routes.ts` |
| owner default "AI on where policy allows" | `apps/api/src/modules/ai/defaults.ts` |
| CLIs | `pnpm --filter @ada/api ai:bench`, `ai:worker` |
| admin card | Settings screen, "Yapay zekâ (ücretsiz yerel model)" |

## 2. Setup (owner action: none; the lead already did it on this Mac)

```bash
brew install ollama && brew services start ollama     # or: ollama serve
ollama pull qwen3:8b                                    # default model (5.2 GB)
```

Nothing else: `ADA_LLM_PROVIDER=auto` (default) picks the local model, falls back to extractive text while the server is down, and the circuit
breaker makes "down" instant (no request hangs on a dead server).

| env | default | meaning |
|---|---|---|
| `ADA_LLM_PROVIDER` | `auto` | `auto` = Claude for high-priority items if `ANTHROPIC_API_KEY` exists, else local, else extractive; or force `local`, `anthropic`, `extractive` |
| `ADA_LLM_BASE_URL` | `http://127.0.0.1:11434` | Ollama or any OpenAI-compatible server (LM Studio `:1234`, llama.cpp `:8080`, vLLM, a GPU box behind a tunnel) |
| `ADA_LLM_API` | `ollama` | `ollama` native `/api/chat` (schema-constrained, thinking off) or `openai` `/v1/chat/completions` |
| `ADA_LLM_API_KEY` | empty | only for hosted OpenAI-compatible endpoints; never needed for Ollama |
| `ADA_LLM_MODEL` / `ADA_LLM_MODEL_FAST` | see section 3 | main model; optional small model used for low-priority work when more than 40 requests wait |
| `ADA_LLM_CONCURRENCY` | `1` | parallel generations (1 is right for a 16 GB Mac) |
| `ADA_LLM_HOURLY_BUDGET_SEC` | `2700` | inference seconds per clock hour the background backlog may use |
| `ADA_LLM_VERIFY` | `why` | second-pass checker: `off`, `why` (only "why it matters"), `all` (summary and synthesis too) |
| `ADA_LLM_BACKLOG` | `true` | background enrichment of the story backlog |
| `ADA_AI_DEFAULT_ON` | `true` | owner default, see section 6 |

Pointing the same code at a GPU box later is two lines: `ADA_LLM_BASE_URL=https://gpu.example` and `ADA_LLM_MODEL=<bigger model>`; if the host is
OpenAI-compatible add `ADA_LLM_API=openai` (and `ADA_LLM_API_KEY` if the host wants one).

## 3. How a story is generated (and why a weak model is still safe)

Everything below is one function, `generateWithGates` (`generate.ts`). The pipeline, the worker CLI and the benchmark call the same code, so
what `ai:bench` measures is what production does.

1. **Pre-LLM gates G1-G4** (source policy, topic, election, evidence). A story that fails them never reaches the model.
   **Topic focus** (`coherence.ts`, local bge-m3 embeddings, no key): a cluster that mixes unrelated events (a USWNT match and a jazz
   festival; a party anniversary and a Schengen reaction) is split by average-link similarity and only the dominant group (most distinct
   sources, then the lead article's group) is sent to the model. Fails open: no embedder, no filtering. Without it a small model
   summarises both events and every fact is "grounded", so no gate objects. `ADA_LLM_COHERENCE=false` switches it off.
2. **Core call**: headline, summary, key points, tags, optional "why it matters". Turkish system prompt, two fictional few-shot turns, JSON
   schema enforced by the server (constrained decoding), temperature 0.2, thinking off.
3. **Synthesis call** (multi-source only, and only when the sources hold enough material, see section 4.5).
4. **Checker call** (`ADA_LLM_VERIFY=why`): a second prompt judges whether "why it matters" is supported by the sources; unsupported or
   unusable checker output means `why` is dropped (never published unverified).
5. **Output gates** on every text: G5 grounding (numbers, dates, names, written-out numbers, cause words, quotes <= 7 words and present in the
   sources), G6 overlap (no run of 8 copied words; name and title runs up to 14 words are exempt), G7 size and evidence ids, G8 neutrality
   (own-voice lexicon, contested-term glossary, filler phrases), G9 attribution on summary / why / every synthesis paragraph, plus the new
   language gate (CJK / Cyrillic / Arabic leaks, English prose, serialization artifacts) and repetition gate (loops, duplicated sentences).
6. **Targeted repair** (local models only): the texts that failed a per-text gate (copied run, loaded word, bad quote, missing attribution)
   are rewritten in one short call that names the copied phrase, with a neutral wording for the most common contested terms
   ("Güney Kıbrıs" becomes "Kıbrıs'ın güneyi"). Up to two rounds, all gates run again afterwards.
7. **Partial acceptance** (local models only): if the headline and summary pass but an optional part (a key point, "why", the synthesis)
   still fails, that part is dropped and the rest is published; a short synthesis gets one synthesis-only retry first. The dropped parts are
   recorded (`salvaged`), nothing failing a gate is ever published.
8. **Full regeneration** once, with the failure named, when the core itself failed (a second attempt that fails again goes to the rescue below).
9. **Rescue from key points** (local models only, after the regeneration): if the summary itself keeps failing (almost always: it copies a source sentence
   of 8+ words, which is hard to avoid when the whole story is one sentence) but at least two short key points pass every gate on their own,
   the summary is composed from them with the sources named ("Haberler.com ve Anadolu Ajansı haberlerine göre: ..."). Abstractive,
   never copied, and measurably better than the verbatim extractive text; recorded as `summary:rebuilt`.
10. **Extractive fallback** (state `ok`, provider `extractive`, reason `gate`: verbatim first sentences with attribution, as before).

Claude keeps the old strict contract (no repair, no partial acceptance), selected by `LlmProvider.free`.

What the gates caught in the real bench (qwen3:8b, 40 clusters, details in section 4):

| failure | example in the bench | gate |
|---|---|---|
| two unrelated stories merged by the cluster, model summarised both | USWNT vs. Jamaica + a Cyprus jazz festival in one summary | G5 grounding (names not in the sources) |
| source sentence copied (8-23 words) | football goal table, concert note, stock index sentence | G6 overlap, then repair rewrote it in 13 of 14 cases |
| contested term in own voice | "Güney Kıbrıs" in a tourism summary | G8, repair swaps the wording |
| loaded certainty adopted from a headline | "kuşatma kesinlikle kırılacak" in own voice | G8 |
| invented cause | "veri sızıntısı nedeniyle" when the source gives none | G5 cause words |
| English / German source with a translated title | "Eğitim Bakanı" as a proper noun | G5 (false positive, see 4.6) |

What the gates do NOT catch (measured by manual grading, section 4.3): fluency slips ("bulduyu iddia etti"), a wrong tense in a headline
("ölüyor"), vague filler ("Ünlü isimler onu anlattı"), and small unsupported colour words ("sabahın ilk saatlerinde", "doğrulandı"). These
are the real quality gap to Claude.

## 4. Model selection by measurement

### 4.1 Method

`pnpm --filter @ada/api ai:bench` takes 40 real clusters (fixed sample `sample.json`: KKTC, Turkey, world, sports, economy; 1-source and
multi-source; Turkish and English sources) from a copy of the real corpus and runs each candidate through `generateWithGates` with identical
prompts. Per story it records gate results, attempts, repairs, latency, output tokens and tokens/s. Run 1 used the first code version and four
models; run 7 is the final code with the two finalists. Nothing here ran on the real database file.

### 4.2 Automatic scores

Run 1 (first prompts and gates, 4 models, 40 clusters):

| model | pass (final) | pass (1st try) | avg s/story | median s | tok/s | stories/h |
|---|---|---|---|---|---|---|
| qwen3:8b | 78% | 63% | 38.9 | 25.1 | 18.8 | 92 |
| gemma3:12b | 70% | 63% | 71.1 | 33.6 | 12.3 | 51 |
| gemma3:4b | 45% | 30% | 30.4 | 24.6 | 34.1 | 118 |
| qwen3:4b | 30% | 23% | 37.9 | 30.2 | 33.0 | 95 |

Run 7 (final code: hygiene, topic focus, repair, partial acceptance, key-point rescue), same 40 clusters:

| model | pass (final) | pass (1st try) | avg s/story | median s | tok/s | stories/h | clean 1st attempt | repaired | partial | regenerated | extractive |
|---|---|---|---|---|---|---|---|---|---|---|---|
| qwen3:8b | **93%** | 63% | 38.6 | 28.2 | 18.7 | 93 | 40% | 15% | 28% | 10% | 8% |
| gemma3:12b | 93% | 57% | 55.0 | 34.9 | 12.3 | 65 | 8% | 48% | 25% | 13% | 8% |

Run 3 (qwen3:8b, `ADA_LLM_VERIFY=all`): 73% pass, 82 stories/h, and the checker rejected at least three claims the sources do support, so the
default stays `why` (checker only on "why it matters").

"Pass (final)" means the published text is AI-written and passed G5-G9; the rest is verbatim extractive text, never a failing AI text.
Most "ok" stories include dropped optional parts (partial) or repairs, which is why the clean-first-attempt column is much lower.
Turkish-ness heuristic (share of Turkish-only letters, no English prose) was 0.10-0.11 for all models, no model leaked other scripts after the
language gate.

### 4.3 Manual grades (rubric 1-5, read against the source text)

Graded by the engineer reading each output next to the sources (run 1 outputs, first prompts; last row = final code on the real run).

| model | outputs graded | faithfulness | fluency | neutrality | usefulness |
|---|---|---|---|---|---|
| qwen3:8b (run 1) | 40 | 3.70 | 3.48 | 4.88 | 3.17 |
| gemma3:12b (run 1) | 22 | 3.73 | 3.64 | 4.59 | 2.82 |
| gemma3:4b (run 1) | 20 | 2.85 | 3.35 | 4.10 | 2.50 |
| qwen3:4b (run 1) | 20 | 3.30 | 2.85 | 4.65 | 2.30 |
| qwen3:8b, final code, real run | 21 | 4.00 | 3.62 | 4.52 | 3.19 |

Raw grades: `.tmp/local-ai/bench/grades-run1.json`. These grades are one reader's judgement, not a blind panel; read them as ordering, not as
absolute quality. Final-code grades are for outputs that already passed the gates (survivor bias: published AI text is better than raw model
text, the gates are part of the system).

### 4.4 Choice

* **Default: `qwen3:8b`** (5.2 GB, thinking disabled through the native API `think:false`; the `/no_think` text switch is not needed).
  Same final pass rate as gemma3:12b after repair, 30% faster (93 vs 65 stories/h), better "usefulness" grade, fewer unrepaired gate hits
  (it needs fewer repairs: 15% vs 48%), less memory pressure on a 16 GB Mac that also runs bge-m3 and the API.
* **gemma3:12b** is the quality alternative on a bigger machine: slightly smoother Turkish, but more attribution and copy errors, slower, and
  8.2 GB. Not worth it on this hardware.
* **No small default fallback.** 4B models pass only 30-45% of the gates and are not faster end to end (repairs eat the gain). When overloaded
  the fallback is extractive text (always safe), not a small model. `ADA_LLM_MODEL_FAST` exists for owners who want one, unset by default.
* Thinking mode: with `think:false` qwen3:8b answers in ~28 s median; leaving thinking on multiplied latency several times in the first smoke
  runs (see progress notes) with no measured gain in gate pass rate.
* One extra Turkish-specialised 7-9B model was not pulled: both finalists already pass 93% after the gates, so the remaining gap is fluency
  and vagueness, which a different 8B model would not close; a larger model on a GPU box would (section 5).

### 4.5 When synthesis is requested

Multi-source synthesis (3 paragraphs: what is known, what differs, what is open) is only generated when the distinct sources hold at least
150 words of material. Thin clusters get summary and key points only. Nothing is padded (BRIEF section 5). Synthesis was published for 25-30%
of stories in the bench.

### 4.6 Known gate false positives and misses (measured)

* False positives: English or German sources with a translated title ("Eğitim Bakanı" looks like an invented proper noun), contested-term
  glossary hits inside quotes, and `verify=all` rejecting supported claims. These cost an AI story, they never publish a bad one.
* Misses (graded by hand, no gate sees them): grammar slips ("kısa süre sonra tehlikenin geçtiğini duyuruldu", "bulduyu"), a wrong tense,
  vague filler ("öne çıktı", "tepki gösterdi" with no content), a "why it matters" that contradicts a key point (15 vs 19 members in
  `y69jguvn`), a summary that is vague about who did what (`zuta6zpy`). These are the real distance to Claude.

## 5. Throughput, backlog and scaling

Measured on this Apple M4 (16 GB), qwen3:8b, concurrency 1, native API, 8-bit KV cache, bge-m3 resident for dedupe:

| measure | value | source |
|---|---|---|
| generation speed | 18.7 tokens/s | run 7 |
| time per story | 38.6 s mean, 28.2 s median | run 7 |
| stories per hour (benchmark, continuous) | 93 | run 7 (40 stories) |
| stories per hour, real run | 70 (150 stories in 7742 s, 113 AI, rest refused before the model or not eligible, with the other agent also using the GPU) | enrich150 |
| inference busy minutes in the last hour of the real run | 26.8 (the rest was waiting / other jobs) | enrich150-stats.json |

Sustained volume: **about 1,700 stories per day** at the web-server default budget (`ADA_LLM_HOURLY_BUDGET_SEC=2700`, 45 of 60 minutes), **about
2,200 per day** on a dedicated worker (3,600 s per hour, `ai:worker`). The corpus currently produces up to 1,500-2,000 stories per day since the
source expansion (5,178 stories between 2026-10-18 and 2026-12-02; the last three days 802, 1,497, 1,970) and about 12% are not model-eligible
(sensitive, source policy, G3/G4), so the Mac is roughly at break-even at peak and comfortable on normal days. The backlog is ordered:
breaking first, then multi-source (they carry the synthesis value), then newest first; old single-source stories wait and are served extractive
until their turn. Stories are cached by content hash, so a story is only re-run when its sources or the prompt version change.

What to do at scale (all use the same code; only env vars change):

1. **Always-on Mac mini / office machine (recommended first step):** run Ollama there, expose it through a private tunnel (Tailscale or
   Cloudflare Tunnel with an access token), set `ADA_LLM_BASE_URL=https://<tunnel>` on the VPS. Cost: hardware only. An M4 Mac mini 16 GB equals
   the numbers above.
2. **Rent one GPU box** (any OpenAI-compatible host: vLLM, llama.cpp server, LM Studio): `ADA_LLM_API=openai`, `ADA_LLM_BASE_URL`,
   `ADA_LLM_MODEL` (a 14-32B model fits and gives better Turkish; re-run `ai:bench` first and keep only a model whose pass rate and grades
   beat qwen3:8b). A consumer GPU does an 8B model at several times the speed measured here.
3. **Small CPU model on the VPS:** not recommended: measured 4B models pass only 30-45% of the gates; keep extractive text there and send heavy
   work to option 1 or 2.

**Worker mode:** `pnpm --filter @ada/api ai:worker` pulls pending stories (breaking first), runs the whole generator and gates locally, and
writes enrichments back. Two modes: against the local database (`ADA_DB_PATH`) or against a remote Ada API
(`ADA_ADMIN_TOKEN=... --api https://...`); the remote mode pulls from `GET /v1/admin/ai/work` and submits results with `POST /v1/admin/ai/submit`, the server re-checks
the gates before accepting a result, so a bad worker cannot publish unverified text. It resumes by itself (pending = no cache entry for the current
content hash and prompt version).

## 6. Defaults, admin and the real run

**Owner default (logged in docs/DEVIATIONS.md):** `ADA_AI_DEFAULT_ON=true` turns AI on for catalog sources whose policy allows excerpts or AI;
link-only, TDM-reserved, `ai-input=no`, noSnippet, bot-challenged, taken-down sources and sources opted out one by one stay off. It is an overlay
applied at load time (no source row rewritten), reversible with one switch in Settings, and each switch lands in `moderation_log`.

**Admin (Settings, "Yapay zekâ (ücretsiz yerel model)")**: read-only status (provider, model, server reachable, queue depth, pass rate, mean
latency, circuit state, last error), the default-on switch, a pause switch (stops the queue without a restart), and per-source opt-out.

### 6.1 Real enrichment run (copy of the real database, never `apps/api/data/ada.db`)

150 real clusters, qwen3:8b, final code, `ai:worker` local-db mode, 7,742 s. Output database `.tmp/local-ai/enrich150.db`, text dump
`.tmp/local-ai/enrich150-outputs.md`, statistics `enrich150-stats.json`, `enrich150-db-stats.json`.

| result | clusters | share |
|---|---|---|
| AI text published (passed all gates) | 113 | 75% of all, 98% of those that reached the model |
| ...of which summary rebuilt from key points | 20 | 13% of all |
| gate failed twice, extractive text | 2 | 1% |
| refused before the model by G3 / G4 (conflict, thin evidence) | 17 | 11% |
| not eligible (sensitive 10, source policy 8) | 18 | 12% |

Reading: 115 clusters reached the model, 113 got AI text (98%). The 93% in the benchmark is lower because the benchmark sample is
deliberately hard (more multi-source, sports tables, world stories) and counts G3/G4 refusals inside the set. Ten samples with the sources are in
`docs/progress/local-ai.md`; four of them are weaker and are marked as such there.

### 6.2 What is worse than Claude (honest list)

* Fluency: manual grade 3.6 / 5. Rare ungrammatical or stilted sentences that no gate detects. Claude produces clean Turkish nearly always.
* Vagueness: the summary can say "tepki gösterdi" without saying what. Usefulness grade 3.2 / 5.
* Rewriting a copied sentence is the weakest step: 18% of summaries are rebuilt from key points and read flatter.
* The 8B checker is too weak to judge summaries (verify=all rejected supported claims), so only "why it matters" is checked, and it is
  dropped (not published) whenever unsupported: only 25-30% of stories show a "why".
* Topic focus and gates make the system conservative: about 25% of clusters end up with extractive text instead of AI text.
* Speed: 39 s per story vs a few seconds for a hosted model; the backlog needs the plan in section 5 above about 2,000 stories per day.

What is better than a naive "call an LLM" pipeline: zero cost, no key, no data leaves the machine, every number, name, date, cause and quote
is checked against the sources before publication, and a failure always degrades to safe extractive text.

### 6.3 Verification (2026-12-06)

`tsc --noEmit` (api, web) clean; `vitest run test/ai` 13 files, 249 tests pass offline with fakes (no Ollama needed); biome clean on owned
paths; `pnpm smoke` 86/86. Live checks are the CLIs (`ai:bench`, `ai:worker`) and need a running Ollama; no unit test touches the network.

### 6.4 Independent grading by the quality judge (Claude, 2026-12-06)

30 stories drawn at random (seed 20261206) from the 113 AI-published stories of the real enrichment run (`.tmp/local-ai/enrich150.db`, qwen3:8b, final
code, all passed G5-G9). Each summary, key points, headline and "why it matters" was read against the titles and excerpts of the source articles
(`.tmp/quality-verify/sample30.txt`). One reader (Claude), not blind to the pipeline. Rubric 1-5.

| criterion | mean | notes |
|---|---|---|
| faithfulness | **4.07** | 10 of 30 outputs (33%) have a defect (<= 3); 2 of 30 contain a real fabrication (<= 2) |
| fluency | **3.47** | stilted or wrong Turkish in 13 of 30 |
| neutrality | **4.73** | no loaded words survived; "katliam" in source headlines was not copied |
| usefulness | **2.87** | 9 of 30 give a reader little (<= 2): vague, trivia instead of the main fact, or the wrong sub-story of a mixed cluster |

What the same stories would score if Claude wrote them (estimate, same rubric): about 4.8 faithfulness, 4.8 fluency, 4.8 neutrality, 4.2 usefulness.
So the local model is about 0.7 below on faithfulness, 1.3 below on fluency and 1.3 below on usefulness. Neutrality is on par because the prompt and
gates enforce it. Outputs that I would not publish at a Claude-level bar: 10 of 30 (33%).

Every hallucination or distortion found (none was caught by a gate; the gates check that numbers, names and dates occur in the sources, not what is
claimed about them):
1. `#19` garbled completion of a truncated source ("...opsiyonunu 18'den..." became "18'den geçiyor"), and the summary describes a transfer detail while the
   headline is about a different event (a mixed cluster).
2. `#28` "yeni bir sistemle başa çıkmaya karar verdi" (invented intent) and a meta sentence "ilk kez Teknoblog haberinde yer aldı" lifted from the excerpt boilerplate.
3. `#30` "TAK'ın faaliyetlerini incelediler" and "mesleki becerileri geliştirmeye yönelik bir etkinlik olarak değerlendirildi" (unsupported evaluation, nobody said it); "öğrenen" for "okuyan".
4. `#10` why-it-matters: the source says investments "ulaştı" (reached 71.8 bn), the output says "aşacak" (will exceed) and adds a conclusion nobody drew.
5. `#22` qualifier lost: "şiddetli El Nino" became "El Nino" (the 6x applies only to severe events), key point says "sıklığını" instead of probability.
6. `#6` "büyükelçilerini ziyaret ederek" for "çağırarak" (summoned, not visited); "protesto bildirdi" instead of "protesto notası verdi".
7. `#18` subject lost: "Ukrayna'nın ... tesislerine saldırısı gerçekleşti" reads as if Ukraine attacked; the source says Russia claims it attacked Ukraine.
8. `#27` and `#21` misattribution: "Haberkıbrıs'a verdiği açıklamada" (it was a written statement), a claim attributed to Anadolu Ajansı that only another outlet made.
9. `#8` obituary trivia in the present tense ("aynı evde yaşıyor ve Cherry Coke içiyordu") for a man who just died, instead of the main facts.
10. Smaller: `#14` "şimdilerden planlanan", `#15` "tehdibi" typo, `#16` "Edgar-Jones'ü", `#20` unnamed outlet attributions.

Most useful fixes if work continues (not done): strip "haberi ilk önce X üzerinde yayımlandı" boilerplate before prompting, a lexical check that a
qualifier in the source (şiddetli, yaklaşık, en az, iddia) survives into the summary, a stricter "one event per summary" rule for mixed clusters,
and a spell-check pass for case suffixes after foreign names. A 14B+ model on a GPU box is the largest single lever.

Capacity and failure behaviour are in section 5; what to keep running and what happens when the Mac is off is in `docs/OWNER-GUIDE.tr.md` section 4.

## 7. Round 9: claim-level faithfulness (ai-quality, 2026-12-07)

Code: `ai/claims.ts` (cheap lexical claim checks), `ai/claimpass.ts` (claim pass: drop or entail), `ai/coherence.ts` (summary vs title similarity gate), `ai/sanitize.ts`
(feed boilerplate such as "haberi ilk kez X'te yer aldı" stripped before prompting), `ai/turkish.ts` (attribution suffix repair), prompt `loc-8`
(facts first: keyPoints, then summary written from them, 3 few-shot turns), `ai/extractive.ts` (no mid-word cuts, no "A, B ve C haberlerine göre:" opening).
`generateWithGates` runs the claim pass on every accepted local story: the summary is split into sentences, every sentence, key point, synthesis
sentence and the "why" is a claim. A claim is dropped (not the story) when it changes tense (future to past), loses a qualifier (şiddetli, yaklaşık,
en az, iddia), adds a number or a number word that no source has, adds intent/cause/decision verbs, talks about the article itself, or credits an outlet
that did not say it. Claims with softer problems or risky verbs, and always the "why", go to one batched entailment call (qwen3:8b, thinking off,
quote-then-judge: "supported" counts only if the quoted evidence really occurs in the sources). If the checker is down, only the "why" is dropped.
One-source low-priority backlog stories get lexical checks only (no extra model call).

### 7.1 Measured offline (fixtures, no model): `apps/api/test/ai/fixtures/regression-set.json`

51 real outputs (30 graded in round 8 + 21 of run 1; 21 judged bad; six round-8 "good" outputs re-labelled after re-reading against the sources), with source text,
output and every defect span. Lexical half only: **18 of 29 catchable major defects dropped, 0 of 256 faithful claims dropped** (0% false reject). Defects
that need the model (invented evaluation, distortion of what was said, subject role swapped) go to the entailment pass; mixed clusters go to the
coherence gate. Test: `test/ai/claims.test.ts` (284 tests in `test/ai`, all offline with fakes).

### 7.2 NOT measured (blocker, be honest)

The Ollama server on 127.0.0.1:11434 was down for the whole of this session (connection refused; `ollama serve` was not running and starting one was
refused by the permission layer, the brief says never start another). Therefore these were NOT run and have no numbers: entailment catch/false-reject
rate on the fixture (scripts kept in `.tmp/ai-quality/eval-scripts/`, copy into `apps/api` to run: `eval-pass.tmp.ts` is the entailment measurement), the 40-cluster regrade with 30 self-graded outputs, qwen3:8b vs gemma3:12b on the new
prompt, stories per hour on loc-8. In the "no checker" mode the offline fixture run drops every "why" (13 clean ones included), as designed, so
"why" coverage must be re-measured before anyone quotes a number. Earlier measurement (round 8, qwen3:8b as judge on all claims) was 14 of 37 defects
caught with 12.5% false rejects, which is why the entailment call is restricted to risky claims plus the "why" and uses quote-then-judge.
To finish: start Ollama, run `pnpm --filter @ada/api exec tsx src/cli/ai-bench.ts` on a copy of `.tmp/ai-quality/e150.db`, then grade 30 outputs.
