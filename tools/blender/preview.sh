#!/bin/sh
# Quick look: renders light+dark previews of a script and composites them over white / black.  usage: tools/blender/preview.sh mark.py
cd "$(dirname "$0")/../.." || exit 1
S=$1; N=${S%.py}; R=.tmp/visual-3d/renders
for v in light dark; do blender -b -P tools/blender/$S -- $v preview 2>&1 | grep -E "Error|Trace"; done
ffmpeg -loglevel error -y -i $R/$N-light-preview.png -f lavfi -i color=c=white:s=480x360 -filter_complex "[1][0]overlay" -frames:v 1 $R/_l.png
ffmpeg -loglevel error -y -i $R/$N-dark-preview.png -f lavfi -i color=c=black:s=480x360 -filter_complex "[1][0]overlay" -frames:v 1 $R/_d.png
ffmpeg -loglevel error -y -i $R/_l.png -i $R/_d.png -filter_complex hstack $R/pv.png
