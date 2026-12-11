# quality-verify progress (resumable)
Scratch: .tmp/quality-verify/ (sample30.txt, nonmerged-top.json, replay*.db, e2e.db, serve1*.db, shots/). Servers used ports 5731 (API) / 5732 (web); stop with `kill $(cat .tmp/quality-verify/{api,web}.pid)`.

- [x] 1a. 30 random AI outputs (qwen3:8b, enrich150.db, seed 20261206) graded against source text: faithfulness 4.07, fluency 3.47, neutrality 4.73, usefulness 2.87 (mean 3.78). 10/30 (33%) have a faithfulness defect (<=3), 2/30 are real fabrications (<=2). Details in docs/LOCAL-AI.md 6.4.
- [x] 1b. Dedupe re-read: 20 multi-source clusters (17 random + 3 largest) and the 60 nearest non-merged cross-source pairs of the replay DB: many missed duplicates (see docs/DEDUPE.md 7). Judge replay (135 judged pairs on the real corpus) removes about 1% of stories.
- [x] 2. SEO: indexable stories 6 of 3,549 -> 716 of 5,178 (13.8%) on the enrichment DB copy after only 150 enriched clusters; seo-lint, sitemaps, RSS checked (docs/STATUS.md).
- [x] fix: headline direction conflict rule (opposite "yükseldi"/"düştü" never one report): features.ts `headlineDirection`, model.ts rule `direction-conflict`, test/cluster/direction.test.ts.
- [x] 4. gates: typecheck, pnpm test (shared 154, mobile 151, web 177, api 1,283), lint exit 0 (15 CSS warnings pre-existing), check:colors, smoke 86/86 (before the direction fix; rerun at the end).
- [x] 3. e2e: fresh DB, live ingest (189 feeds, 4,536 new articles -> 3,423 stories, 426 multi-source; pipeline:once uses the algorithmic cluster, no embeddings), ai-worker --limit 60 stopped after 6 stories (5 AI ok, 1 refused; 15 model calls, about 65 s per summary under memory pressure: swap 4.4 GB, other tools running, vs 38.6 s in the benchmark), API+web on 5731/5732, 6 screens reviewed in browser (home 1280 light, story 1280 light, home 390 dark, story 390 dark and light, search 1280 dark), admin merge -> old URL 308 to target, merged story absent from RSS. All servers and the worker stopped; Ollama left running.
- [x] 5. docs: STATUS.md (Sources and duplicates + Free local AI), OWNER-GUIDE.tr.md section 4, DEVIATIONS.md, LOCAL-AI.md 6.4, DEDUPE.md 7. Final gates: typecheck green, pnpm test shared 154 / mobile 151 / web 177 / api 1,283 green, lint exit 0 (15 pre-existing warnings), check:colors OK, smoke 86/86.

## Visual findings (real content)
- Fine: cards, AI summary box, key points, dark and light, 390 and 1280, search, ticker (digits animate on load, looked garbled in 2 screenshots, settled in a zoom).
- Problem: a source logo is used as the hero photo (Sağlık Bakanlığı crest on a card); the logo filter only checks URL words. Not fixed.
- Problem: headline stays the lead article's old wording while the AI summary reflects later news (EURO 2028 draw: headline "bu akşam belli olacak", summary "kura çekimi yapıldı", 19-source story).
- Problem: extractive teaser of non-AI stories starts with generic attribution ("X ve Y haberlerine göre...") and cuts mid-word.
- Problem: duplicates visible in the first RSS page (two Ford recall stories) until the judge/story-level merge runs.
