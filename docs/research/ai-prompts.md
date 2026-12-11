# AI prompt design notes (ai-content)

Prompt version `ai-1` (`PROMPT_VERSION`, part of the `ai_outputs` cache key: inputHash + model + promptVersion).

## Principles
- Input is headline + excerpt + source name + time only (CONTENT-POLICY 5.1). Private article text only if `effectiveSourcePolicy.articleTextForAI` (none in the catalog).
- Input sits inside a `<veri>` block that the system prompt declares untrusted data; instructions inside it are ignored.
- Fixed Turkish system prompt per task (story, article, digest, ask, translate) with shared rules: no invention of numbers/dates/names, no speculation/cause/opinion/loaded words, attribute claims ("X'e göre"), never copy 8+ consecutive words, refuse on conflict or thin evidence, JSON only.
- The fixed system prompt is sent with `cache_control` (prompt caching); variable data goes in the user turn.
- Structured output via JSON schema (`output_config.format`): story `{headline|null, summary, why|null, keyPoints[{text, evidence[article ids]}], synthesis|null}`, digest `{lines[{shortId,line}]}`, ask `{answer, cited[], refuse}`, translate `{headline, excerpt}`.
- Temperature is omitted: the 5.5 models reject non-default sampling parameters (see DEVIATIONS). Determinism comes from the cache and the gates, not sampling.
- Models: `ADA_AI_MODEL_FAST` (stories, articles, translation), `ADA_AI_MODEL_SMART` (digest, Ask).

## Gates after generation (pure functions, `modules/ai/gates.ts`)
G5 grounding (numbers, dates, proper nouns in the folded input corpus), G6 overlap (8-word runs), G7 size/format, G8 neutrality (`data/policy/contested-terms.json` DRAFT + own-voice lexicon + certain-future suffixes), G9 attribution (+ headline fidelity). G6/G7-only failures are regenerated once with a `retryNote`; anything else falls back to the extractive text, which passes the same size/attribution gates.

## Failure handling
Provider error, budget exhausted (`ai_usage_daily` vs `ADA_AI_DAILY_BUDGET_USD`), refusal/invalid/truncated output: extractive fallback with a reason; deterministic failures are remembered for 30 min to avoid retry storms.

## Ask
Retrieval over stored story headlines/excerpts; refusals before any model call for election, advice, personal data, off-topic; thin evidence refuses; answers need a valid citation, grounding, no overlap, neutrality, attribution; questions logged 30 days without any device token.
