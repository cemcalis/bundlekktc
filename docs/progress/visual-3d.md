# visual-3d progress (resumable)
Started 2026-12-08. Role: visual-3d-engineer. Blender 5.3.0 at /opt/homebrew/bin/blender (already installed, no sudo).
## Plan / status
- [x] 1 Blender (final re-renders of mark light, shapes, store 1-2 running/ran last; see Log) scripts + renders (mark stills, loop, store heroes, 6 shapes, hero poster)
- [x] 2 Web Hero3D (raw WebGL2, no three: size budget) + mounts (404, briefing)
- [x] 3 Motion (existing tokens/ticker/skeleton/view transitions documented; no duplicate CSS added) tokens + docs/VISUAL3D.md
- [x] 4 Mobile: expo-image stills/animated webp (no new native dep) mounted in onboarding
- [ ] 5 Verify: tsc, vitest, biome, check:colors, size, Lighthouse, WebGL-off, iOS sim screenshots
## Log
- 04:2x Blender works headless (CPU Cycles; Metal GPU kernel compile hangs/is slow, so CPU is default, ADA_3D_GPU=1 to opt in). tools/blender: lib.py, mark.py, scenes.py, encode.mjs, render-all.sh, preview.sh. Mark stills + loops rendered; hero/shapes/store queued (.tmp/visual-3d/all.log).
- ffmpeg libsvtav1 cannot write AVIF alpha plane: transparent assets are WebP (alpha) + palette PNG; opaque (shapes, store) get AVIF+WebP+JPEG.
- Web: apps/web/src/features/visual3d {Hero3D.tsx, gl.ts, shaders.ts, scene.ts, gate.ts, visual3d.css, gate.test.ts}. Raw WebGL2 SDF glass (no three: see DEVIATIONS). Mounts: not-found.tsx (replaced DomeIllustration), gunun-ozeti/page.tsx header (md+), States.tsx EmptyState full page (new `hero` prop).
- Measured: three (esbuild minified, tree-shaken, WebGLRenderer + MeshPhysicalMaterial transmission + 3 meshes) = 134 kB gzip; our island gl.js+shaders.js+scene.js = 5.0 kB gzip unminified.
- Shader checked in the browser pane (own tab, local static harness): light and dark render; screenshot seen. Framing/palette matched with the Blender hero (camera 8.2).
- Mobile Hero3DStill + OnboardingScreen mount written; loop webp encoder switched to img2webp 15 fps (first try 866 KB > 600 KB budget).

## Final (2026-12-08)
Gates: `pnpm --filter @ada/web typecheck` ok; web vitest 207 pass; mobile vitest 156 pass; biome per changed file clean (whole-repo `biome check` crashed here with "Linter process terminated abnormally", per-file works); `check:colors` ok; `pnpm smoke` 86/86. Mobile `tsc` has errors only in other agents' in-flight growth files (none in visual3d/onboarding).
Sizes: web/public/3d 1.4 MB total (stills 8-54 KB, shapes jpg/avif/webp 27-51 KB, loops webm 99-114 KB, mov 135 KB), mobile loops 208/228 KB webp, stills 18/24 KB; island 4.0 kB gzip.
Lighthouse mobile (3 runs median) before/after island: 0.98/0.98, LCP 1375/1375, CLS 0/0, TBT 5/5. First attempt without the interaction gate: TBT 4191 ms (software GL in lab), so the island now waits for first user interaction.
Screenshots (.tmp/visual-3d/shots): 404-light-desktop-live, 404-dark-mobile-live, 404-dark-webgl-off-fallback, 404-light-reduced-motion, 404-light-kolay-mod, 404-light-save-data, 404-light-no-interaction-lab, empty-state-normal-live, empty-state-kolay-mod, shader-harness-light-dark, ios-onboarding-light/dark/pair (own iOS 27.2 simulator via simctl, Debug build + Metro 8095, simulator deleted afterwards), shapes-contact-sheet, store-ios-contact-sheet, store-android-contact-sheet; lh-*.json.
Not done / not verified: real device (60 fps, battery), Safari/Firefox WebGL, VoiceOver/TalkBack, Android emulator run of the onboarding (not started), HEVC-alpha .mov playback on a device, live GL on iOS (not built), Play feature graphic and store frames not reviewed at 100% (contact sheets only), AVIF for transparent stills (encoder limit).
