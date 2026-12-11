# web-perf progress (2026-12-01)
Scratch: .tmp/web-perf (ada.db via pipeline:once, logs), build dir apps/web/.next-perf, ports API 5711 / web 5713.
Lighthouse: ~/.npm/_npx/0f94ee7615faf582/node_modules/.bin/lighthouse (13.6.0).
## Milestones
- [ ] baseline build + seeded API
- [ ] baseline LH (simulate + devtools) on 6 routes
- [ ] trace analysis of simulate gap
- [ ] fixes
- [ ] after LH + screenshots before/after
- [ ] INP / CLS / reduced-motion probes
- [ ] docs/PERFORMANCE.md + verify suite

## Findings (2026-12-01)
- Baseline (fresh prod build, seeded API 2826 stories, warm images): simulate home .93 story .88 article .84 kisa .80 store 1.0 rehber 1.0; devtools .93/.91/.88/.87/.98/.98 (TBT 200-350 ms at 4x CPU).
- Earlier "0.85" runs: images were not reachable/cold; real cause below.
- ROOT CAUSE of simulate gap: Lantern LCP = max end time of ALL non-low-priority-image nodes (every script, font, css) that finished before the observed LCP, because the pessimistic graph treats everything as blocking (lantern.mjs in scratch reproduces: pess 4.9 s / opt 4.0 s for Story; last script + final CPU node set the time). Observed LCP is 0.15 s after FCP, so every KB of JS counts ~10-15 ms of simulated LCP. Static text pages (LCP=FCP text) use the FCP graph => 1.0.
- Done: Radix Dialog/Popover/Dropdown lazy facades (components/ui/Overlay + overlay-ctx/impl, shell Language/Region switchers).
- Done: IntentLink (prefetch on intent) for story cards, tabs, header links: `_rsc` prefetch requests on home 17 -> 0, TBT drop; ImageWithFallback hook slimming + preconnect; INP/CLS/reduced-motion probes (scratchpad web-perf/inp*.json): worst interaction 112 ms (4x CPU, slow 4G), CLS 0, reduced-motion 0 running animations.
- Measured (http/1.1 lab server): applied/devtools all 6 routes 0.97-0.98; simulate: store/rehber 1.0, article/home/story/kisa 0.81-0.85.
- Discovery: lab server is HTTP/1.1, Lantern then queues the ~27 parser-initiated requests over 6 connections; testing behind a local h2 proxy (h2proxy.mjs, self-signed) = production-like.
- Zod chunk (44 kB gz initial, via barrel `@ada/shared` w/o sideEffects:false) is real but removing it only buys ~0.15-0.2 s simulated LCP (lantern2.mjs what-if).
- Resume hints: servers (stop when done): API 5711, web 5713, h2 proxies 5715/5716; pids in .tmp/web-perf/*.pid, scratchpad web-perf/h2/*.pid.

## Final (2026-12-01)
- docs/PERFORMANCE.md written (numbers, method, root cause, remaining work). DEVIATIONS "web-perf" added.
- Verify: tsc clean, vitest web 113 passed, check:colors OK, check-logical-props OK, biome: 0 findings in owned paths (8 warnings elsewhere: api ingest, TranslationBox, scripts), `next build` OK (.next-perf).
- Functional probes on prod build pass (dialog/filter/report/language/region; popover verified on styleguide build). INP worst 112 ms, CLS 0, reduced-motion 0 animations.
- Not done: sideEffects:false for packages/shared, lazy HomeTabs panels (other owners). Simulate misses: home .81/.86(h2), article .85/.88(h2).
- All servers stopped at the end (5711, 5713, 5715, 5716, 5714).
