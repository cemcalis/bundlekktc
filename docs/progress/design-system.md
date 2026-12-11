# design-system (round 10) progress
Scratch: `.tmp/design-system/` (ada.db copy of web-polish db; start-api.sh 5910, start-web.sh/build-web.sh 5911, shots/), tools in session scratchpad `design-system/` (shots.mjs, lh.mjs, node_modules symlink). Stop: `kill $(lsof -tiTCP:5910 -sTCP:LISTEN) $(lsof -tiTCP:5911 -sTCP:LISTEN)`.

## Baseline (before, build `.next-ds0`, home, Lighthouse mobile default throttling, 3 runs)
perf 1.00 / a11y 1.00 / bp 1.00 / seo 1.00, LCP 1812-1814 ms, CLS 0, TBT 29-59 ms, FCP 970 ms, 556 KB. Before screenshot: `.tmp/design-system/shots/before-home-390-{light,dark}.png` (bg rgb 247,243,234 / 8,22,28).

## Milestones
- [x] M0 baseline
- [x] M1 tokens.ts pure B/W palette + glass tokens, contrast.mjs green (220 pairs, 0 fail), tokens.css regenerated
- [x] M2 web: glass.css rebuild, theme (auto-by-time), meta theme-color, remove warm tones
- [x] M3 mobile: theme (auto, amoled merged), glass tuning, widgets (iOS colorsets + Android xml), brand assets
- [x] M4 screenshots web 390/1280 light/dark, iOS simulator
- [x] M5 ui-review + a11y review fixes, Lighthouse after, docs (DESIGN, BRAND, WIDGETS), gates
- M1b (done): android widget colors regenerated from tokens (glow -> glass_hi/glass_edge, ada_widget_bg.xml), iOS widget colorsets regenerated + AdaBackground neutral, brand kit script de-sanded (K.sand50 -> white, files wordmark-white / lockup-white; api brand-mark.ts + social templates.ts SAND -> LIGHT/white; kit regenerated). Not yet: web theme/auto-by-time/meta, mobile theme, screenshots.
- M2 (done, web): theme "auto" (19:00-07:00 local, resolved by pre-paint script + 60 s timer, cookie ada-theme=auto; en/tr label Shell.theme.auto), themeColorFor() for viewport meta, admin ThemeButton cycles 4 modes, glass.css tuned (flat bar, shadeMix + shadowSm tokens: no grey cast on white), ThemeSwitcher icon shrink bug fixed. Screens seen: .tmp/design-system/shots/b-*, sheet-390-{light,dark}.png (story, search, briefing(empty), settings, 404, ozet) + home 1280. Web build `.next-ds1` served on 5911 (api 5910), stop at end.
- Lighthouse home mobile (default throttling, prod build): BEFORE (3 runs, quiet machine) perf 1.00, LCP 1812-1814 ms, CLS 0, TBT 29-59 ms. AFTER (3 runs, machine busy with other agents) perf 0.98-0.99, LCP 1812-1821 ms, CLS 0, TBT 105-125 ms, a11y/bp/seo 1.00, 556 KB (unchanged). Control: old build re-run under the same load = perf 0.96-0.99, TBT 92-183 ms => TBT delta is machine load, not glass. Raw: .tmp/design-system/lh/.
- Mobile: theme auto (amoled removed -> dark), Aura neutral (tint only), GlassSurface rim per-side + specular, android+iOS widget colors; ios prebuild --clean (APP_VARIANT=development) + Debug build in .tmp/design-system/dd OK, installed on sim 5FC580F4; Metro 8092 (RCT_jsLocation set). Blocked: other agent's visual3d assets (mark-light.webp) not resolvable yet.

- M3-M5 (done 2026-12-08): iOS simulator (Adadev Debug, Metro 8092) seen in screenshots: splash (pure black + white dome, dark), home dark, reader dark (liquid glass back/more buttons, dock with rim), Ben/settings dark (Sistem/Acik/Koyu/Otomatik), Gunun Ozeti empty state dark, widget guide dark; home light seen earlier. Web a11y probe (puppeteer, tr home/ara/ayarlar at 390 light and 1280 dark): 0 unnamed controls, visible 2px focus outline everywhere, skip link first, landmarks ok, reduced-motion + reduced-transparency => backdrop-filter none and solid surfaces. Minor: native 16px checkboxes in settings (label wraps the row, hit area larger).
- Not seen: widgets on a real Home Screen (simulator was shared and kept relaunching), Android visuals re-driven, VoiceOver/TalkBack, real device. A launch snapshot cached by iOS showed the OLD warm splash once; the real splash (after relaunch) is pure black/white.
