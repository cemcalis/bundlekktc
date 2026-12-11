"""Ada 3D brand mark: glass dome + amber swell. Stills (transparent) for light and dark UIs, and a seamless sway loop.

  blender -b -P tools/blender/brand_mark.py -- --variant light --out .tmp/visual-3d/work/mark [--size 1280] [--samples 96]
  ... --loop 48 --size 512 --samples 40     (frames mark-<variant>-0001.png ...)
"""
import argparse
import math
import os

import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--variant", default="light")
ap.add_argument("--out", required=True)
ap.add_argument("--size", type=int, default=1280)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--loop", type=int, default=0, help="frames of the sway loop; 0 = single still")
a = ap.parse_args(lib.argv())

P = lib.PALETTE
lib.reset()
dome, swell = lib.brand_mark()
v = a.variant
if v == "light":  # sits on pure white: smoky ink glass, amber candy swell
    lib.assign(dome, lib.glass_material("dome", "#1B2024", roughness=0.04, ior=1.5))
    lib.assign(swell, lib.candy_material("swell", P["accent"]["light"], glow=0.12))
else:  # sits on pure black: frosted ice glass, glowing amber swell
    lib.assign(dome, lib.glass_material("dome", "#DCE8EE", roughness=0.1, ior=1.45))
    lib.assign(swell, lib.candy_material("swell", P["accent"]["dark"], glow=0.55))

root = bpy.data.objects.new("root", None)
bpy.context.scene.collection.objects.link(root)
for o in (dome, swell):
    o.parent = root
lib.studio(v)
lib.camera(loc=(0, -11.5, 0.0), lens=80)
lib.setup_render(a.size, a.size, a.samples)
os.makedirs(os.path.dirname(a.out), exist_ok=True)

# pose: slight 3/4 view for a still
root.rotation_euler = (math.radians(-7), 0, math.radians(-18))
if a.loop:
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, a.loop
    for f in range(1, a.loop + 1):
        t = 2 * math.pi * (f - 1) / a.loop
        root.rotation_euler = (math.radians(-6 + 4 * math.sin(t + 1.2)), 0, math.radians(26 * math.sin(t)))
        root.keyframe_insert("rotation_euler", frame=f)
    sc.render.filepath = f"{a.out}-{v}-"
    bpy.ops.render.render(animation=True)
else:
    lib.render_still(f"{a.out}-{v}.png")
