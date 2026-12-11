#!/bin/sh
# Re-renders every asset (about 40 min on an M4, CPU Cycles) and encodes it. Needs blender, ffmpeg, cwebp on PATH.
# usage: tools/blender/render-all.sh [mark|hero|shapes|store|encode]   (no arg = everything)
cd "$(dirname "$0")/../.." || exit 1
B="blender -b -P tools/blender/"
want() { [ -z "$1" ] || [ "$1" = "$2" ]; }
if want "$1" mark; then for v in light dark; do ${B}mark.py -- $v still; ${B}mark.py -- $v loop; done; fi
if want "$1" hero; then for v in light dark; do ${B}scenes.py -- hero $v; done; fi
if want "$1" shapes; then for n in 1 2 3 4 5 6; do for v in light dark; do ${B}scenes.py -- shape $n $v; done; done; fi
if want "$1" store; then for n in 1 2 3 4 5; do ${B}scenes.py -- store ios $n; ${B}scenes.py -- store android $n; done; ${B}scenes.py -- store feature 0; fi
for m in stills shapes loops store; do node tools/blender/encode.mjs $m; done
