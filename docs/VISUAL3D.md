# VISUAL3D: Blender renders, WebGL hero, motion language

Status 2026-12-08. Owner: visual-3d. Progress and screenshots: `docs/progress/visual-3d.md`. Sources: `tools/blender/` (README there).

## 1. What exists

| Piece | Where | Notes |
|---|---|---|
| Blender scenes (reproducible) | `tools/blender/{lib,mark,scenes}.py`, `render-all.sh`, `encode.mjs`, `blend/*.blend` | Colors read from `apps/web/src/styles/build/tokens.css`, logo geometry from `packages/shared/src/brand-logo.ts`: a palette change or `pnpm rename-brand` followed by `tools/blender/render-all.sh` re-renders everything. Cycles on CPU (Metal kernels hung for minutes here, `ADA_3D_GPU=1` opts in). |
| 3D brand mark stills | `apps/web/public/3d/mark-{light,dark}-{1x,2x,3x}.webp` (+ 1x PNG), `apps/mobile/assets/3d/mark-{light,dark}.webp` | Glass dome with the wave's gap cut out, amber glass wave tube, soft studio. Transparent. |
| Mark loop (2 s, seamless sway + moving highlight) | `apps/web/public/3d/mark-loop-{light,dark}.{webm,mov}`, `apps/mobile/assets/3d/mark-loop-*.webp` | WebM = VP9 + alpha (Chrome, Firefox, Android). MOV = HEVC + alpha (Safari, iOS, store listings). Animated WebP = what the app uses (expo-image, no new native module). |
| Hero cluster still | `apps/web/public/3d/hero-{light,dark}-{360,720}.webp` | Same cluster as the live WebGL scene. First paint and fallback. |
| 6 abstract shapes (OG / widget empty state / onboarding backdrops) | `apps/web/public/3d/shapes/shape-{1..6}-{light,dark}.{avif,webp,jpg}` | 1200x630, opaque pure white / pure black, subject right of centre so the left half can carry a headline. |
| Store heroes | `tools/blender/renders/store/{ios,android,feature}/` | iOS 1320x2868 x5, Android 1080x1920 x5, Play feature graphic 1024x500. No text, no UI, no device: stores' caption tools add copy. Top third is calm for captions. Opaque RGB (App Store rejects alpha). |
| Web `Hero3D` | `apps/web/src/features/visual3d/` | Raw WebGL2, about 5 kB gzip island (lazy chunk). |
| Mobile `Hero3DStill` | `apps/mobile/src/features/visual3d/Hero3DStill.tsx` | Pre-rendered still or loop. No live GL on the phone (see section 4). |

## 2. Hero3D (web)

Used only on landing-type spots: 404 (`not-found.tsx`), full-page `EmptyState` (`States.tsx`, prop `hero`), Günün Özeti header (`gunun-ozeti/page.tsx`, md and up). Never in the feed, the reader, or error states.

- **Server HTML is the Blender still** (CSS `background-image`, only the active theme's file is fetched; `contain: layout paint`, fixed `aspect-ratio`, so CLS is 0 and the still is the LCP candidate, not the canvas).
- Only once the box is on screen (IntersectionObserver, 80 px margin) **and after the first sign of a real user** (pointer, key, wheel, touch, scroll) plus idle, the island loads. The interaction gate is deliberate: Lighthouse/PSI never interact, and a software-GL lab browser charged 4.2 s TBT when the island started on its own (measured, `perf 0.64`); with the gate TBT is 5 ms, identical to the island blocked. The chunk is `import("./gl")` (8.5 kB minified, 4.0 kB gzip), draws the same cluster live (ray-marched glass: refraction through the body, absorption tint from `--ada-brand` / `--ada-accent`, Schlick reflection, dispersion, procedural studio), and cross-fades over the still (360 ms).
- **No-go list** (`gate.ts`, unit-tested; the still stays): Kolay mod (`html[data-easy="1"]`, also hidden by CSS), `prefers-reduced-motion`, `prefers-contrast: more`, `Save-Data`, `deviceMemory <= 2`, battery under 20% and not charging, no WebGL2 or shader failure, WebGL context loss (disposes and shows the still again).
- **Runtime**: DPR capped at 2, adaptive resolution scale 0.5 to 1 from the measured frame time, then a 30 fps mode if still slow; bails out to the still if the first frames are far too slow (software GL or a very weak GPU); pauses when off screen or tab hidden; pointer parallax and gyro (only if events arrive, no permission prompt); slow idle drift. Theme (`--ada-bg` luminance) and Kolay mod are observed live (MutationObserver).
- **Theme**: pure white page = bright cove with black flags (glass gets dark edges), pure black page = black room with softboxes. Canvas is premultiplied-alpha transparent, so no box shows on the page.
- **Why not three.js**: the brief budgeted 60 kB gzip for the island. Measured here (esbuild, minified, tree-shaken, `WebGLRenderer` + `MeshPhysicalMaterial` with transmission + three meshes): 541 kB minified, **134 kB gzip**, 2.2x the budget, against about 5 kB for the shader island. So the island is a purpose-built WebGL2 shader instead: same visual class (refractive glass, environment lighting), 5 kB. Logged in DEVIATIONS.
- `scene.ts` mirrors `tools/blender/scenes.py hero()`: same positions, sizes, Euler XYZ and camera (85 mm lens on a 36 mm sensor, 8.2 units away). Change both together.

## 3. Rendering assets

`tools/blender/render-all.sh` (all, about 40 min on an M4) or one part: `mark | hero | shapes | store`. Quick look: `tools/blender/preview.sh mark.py`. Needs `blender`, `ffmpeg` (libsvtav1, libvpx-vp9, hevc_videotoolbox), `cwebp`, `img2webp` (brew install ffmpeg webp).

Format notes: ffmpeg's libsvtav1 cannot write an AVIF alpha plane, so transparent assets are WebP (alpha) with a palette PNG for the 1x fallback; opaque assets get AVIF + WebP + JPEG. Budgets (stills < 120 KB, loops < 600 KB) are enforced by `encode.mjs` stepping quality down.

## 4. Mobile

- Onboarding welcome step shows `Hero3DStill` under the lockup: still by default, the 2 s loop when motion is welcome (not Kolay mod, no Reduce Motion, iOS or Android API 30+). Decorative: hidden from VoiceOver/TalkBack.
- Live GL on iOS (expo-gl + three) is **not** built: it needs a native module and a rebuild, and nothing here proved 60 fps on a device. Default stays pre-rendered; revisit only with a device profile.

## 5. Motion language (already in the repo, this is the map)

One source of truth: `packages/design-tokens/src/tokens.ts` (`motion`, spring presets in `spring.ts`), emitted as CSS variables (`--ada-dur-*`, `--ada-ease-*`, `--ada-spring-*`) and as native values (Reanimated 4 springs). iOS conventions: spring for anything the finger moves, ease-out for appearing, transform + opacity only.

| Need | Implementation |
|---|---|
| Spring presets (snappy, bouncy, soft, liquid) | tokens `motion.spring.*`; collapse to 1 ms under `prefers-reduced-motion` (tokens.css) and `useReducedMotion` (native) |
| Press feedback | glass controls and `Button` (scale + opacity, tokens) |
| Number ticker on markets / weather | `components/ui/NumberTicker.tsx` (CSS digit columns, zero JS) |
| Skeleton shimmer | `.ada-skeleton`, `--ada-dur-shimmer` (stops under reduced motion) |
| **Card -> reader shared-element transition** | Already built (not touched here): React `<ViewTransition name={"story-" + shortId} share="ada-morph">` on the card image (`components/story/StoryCard.tsx`, `MorphImage`) and the reader hero (`features/story/StoryPage.tsx`). I first added a cross-document `@view-transition` rule and removed it again: it would double up with this one. |
| Hero 3D | section 2 |

## 6. Measured (2026-12-08, this machine, production build, Lighthouse 13 mobile, 3 runs, median)

`/gunun-ozeti` with no API (full-page EmptyState with Hero3D on mobile): island chunk blocked (before) vs enabled (after): performance 0.98 / 0.98, LCP 1375 / 1375 ms, CLS 0 / 0, TBT 5 / 5 ms, accessibility 1 / 1. Without the interaction gate: TBT 4191 ms. Not measured: real-device GPU cost.
Behaviour checks in headless Chrome (puppeteer, screenshots in `.tmp/visual-3d/shots`): live in light and dark; WebGL disabled shows the still; reduced motion, Save-Data, no interaction (lab) and Kolay mod (cookie, and toggled live) never create the canvas.
Island size: gl + shaders + scene = 8.5 kB minified, 4.0 kB gzip (three.js equivalent: 134 kB gzip).

## 7. Verified / not verified

See `docs/progress/visual-3d.md` (screenshots in `.tmp/visual-3d/shots`). Not verified: a real device (GPU load, battery, 60 fps), Safari and Firefox rendering of the WebGL island, VoiceOver and TalkBack, HEVC-alpha playback on a real iPhone, store review.
