# tools/blender

Headless Blender 5.x scenes for the Ada 3D assets. Everything is derived from the repo (design tokens, logo geometry), so a palette or name change is one command:

```sh
brew install --cask blender ffmpeg webp       # once (Blender is free, official cask)
tools/blender/render-all.sh                   # all assets, then encode (about 40 min on an M4, CPU)
tools/blender/render-all.sh shapes            # or one of: mark hero shapes store
tools/blender/preview.sh mark.py              # 480 px light + dark contact sheet in .tmp/visual-3d/renders/pv.png
```

| File | Role |
|---|---|
| `lib.py` | token + logo-path readers, glass materials, studio lights, primitives (sphere, torus, slab, capsule, twisted ribbon), render setup |
| `mark.py` | the Ada mark as glass: `-- <light\|dark> <still\|loop\|preview>` |
| `scenes.py` | `-- hero <v>`, `-- shape <1-6> <v>`, `-- store <ios\|android\|feature> <n>`; `hero()` mirrors `apps/web/src/features/visual3d/scene.ts` |
| `encode.mjs` | `stills \| shapes \| loops \| store`: PNG renders to WebP / AVIF / JPEG / WebM / HEVC-alpha MOV / animated WebP within the size budgets |
| `blend/*.blend` | the saved scenes (open in Blender to tweak by hand) |
| `renders/store/` | App Store / Play Store hero renders (not shipped in the apps) |

Renders go to `.tmp/visual-3d/renders` (override with `ADA_3D_OUT`). Cycles runs on the CPU by default; set `ADA_3D_GPU=1` for Metal (the first kernel compile took many minutes here).
