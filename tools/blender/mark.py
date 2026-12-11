"""3D brand mark. blender -b -P tools/blender/mark.py -- <light|dark> <still|preview|loop> [width]
still   -> transparent PNG 960x720 (3x), the encoder downsizes for 1x/2x
preview -> 480x360 low samples
loop    -> 60 PNG frames (2 s @ 30 fps, seamless sway + moving highlight) at 480x366
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from lib import *

variant, mode = (argv() + ["light", "still"])[:2]
tk = tokens(variant)
reset()
L = variant == "light"
# polished white / black dome + a luminous glass-covered accent wave: monochrome page, one colour
dome_m = lacquer("dome", "#000000" if L else "#6E6E6E", top_hex="#4A4A4A" if L else "#B5B5B5")  # inverse of the page: always reads
wave_m = glow("wave", tk["accent"], strength=0.35 if L else 0.6)
root, dome, wave = build_mark(dome_m, wave_m, depth=0.26, bevel=0.11, tube=0.17)
world(variant)
studio(variant)
# dark flags give clear glass edges to catch on a white page; on black the white strips already do
if L:
    for loc in ((-4.2, -4, 2.5), (4.2, -4, 2.5)):
        bpy.ops.mesh.primitive_plane_add(size=1, location=loc)
        pl = bpy.context.active_object
        pl.scale = (1.4, 0.05, 3.2)
        pl.data.materials.append(solid("flagblack", "#000000", rough=0.5))
        point_at(pl)
camera((0, -16, 1.5), (0, 0, 0), lens=85)
# no shadow catcher: on a transparent page asset it leaves a faint box veil; the glass floats
W, H, S = {"still": (960, 720, 128), "preview": (480, 360, 24), "loop": (480, 366, 32)}[mode]
sc = render_setup(W, H, samples=S)
root.rotation_euler.z = math.radians(-14)
if mode == "loop":
    sc.frame_start, sc.frame_end = 0, 59
    for f in range(60):
        sc.frame_set(f)
        t = f / 60 * 2 * math.pi
        root.rotation_euler.z = math.radians(16) * math.sin(t)
        root.rotation_euler.x = math.pi / 2 + math.radians(4) * math.cos(t)
        for l in bpy.data.objects:
            if l.name.startswith("strip"):
                l.location.z = 1 + 0.8 * math.sin(t + (0 if l.name.endswith("L") else math.pi))
        render_still(os.path.join(OUT, f"mark-loop-{variant}", f"f{f:03d}.png"))
else:
    render_still(os.path.join(OUT, f"mark-{variant}-{mode}.png"))
    if mode == "still":
        save_blend(f"mark-{variant}")
