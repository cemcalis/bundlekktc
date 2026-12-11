"""Hero cluster, 6 abstract shapes, store hero scenes.
blender -b -P tools/blender/scenes.py -- hero  <light|dark> [preview]
blender -b -P tools/blender/scenes.py -- shape <1..6> <light|dark> [preview]
blender -b -P tools/blender/scenes.py -- store <ios|android|feature> <1..5> [preview]
No text, no UI, no device frames: the stores' own caption tools add copy (top third of each store frame is left calm).
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from lib import *

d = lambda a: math.radians(a)
A = argv()
kind = A[0]
preview = "preview" in A


def hero(P, r):
    # Mirrors apps/web/src/features/visual3d/scene.ts (same positions, sizes, Euler XYZ); keep the two in sync.
    slab(r, P["teal"], (1.5, 1.0, 0.28), 0.12, (-0.2, 0.0, 0.0), (d(-14), d(29), d(9)))
    sphere(r, P["amber"], 0.62, (0.95, -0.35, 0.35))
    torus(r, P["clear"], 0.85, 0.17, (0.1, 0.5, -0.1), (d(62), d(-18), d(0)))


def shapes(n, P, r):
    if n == 1:
        sphere(r, P["teal"], 1.0, (0.2, 0.0, 0.0)); sphere(r, P["amber"], 0.6, (-1.3, -0.5, 0.5)); sphere(r, P["clear"], 0.42, (1.6, -0.7, 0.6))
    elif n == 2:
        slab(r, P["teal"], (2.3, 1.5, 0.35), 0.16, (0.0, 0.0, 0.0), (d(-12), d(32), d(10)))
        slab(r, P["clear"], (1.7, 1.1, 0.3), 0.14, (0.7, -0.5, 0.7), (d(10), d(-24), d(-14)))
    elif n == 3:
        ribbon(r, P["amber"], 5.0, 1.0, 0.1, 540, 140, (0, -0.4, 0), (d(0), d(25), d(15)))
    elif n == 4:
        torus(r, P["teal"], 1.2, 0.34, (0, 0, 0), (d(58), d(-20), d(10))); sphere(r, P["amber"], 0.5, (0.1, -0.1, 0.2))
    elif n == 5:
        slab(r, P["teal"], (3.0, 0.5, 0.5), 0.25, (0, -0.55, 0), (d(-8), d(20), d(0)))
        sphere(r, P["amber"], 0.85, (0.0, 0.3, 0.2))
    elif n == 6:
        for i, (L, pos, rot, m) in enumerate([(1.8, (-0.9, 0.9, 0), (0, 0, d(25)), "teal"), (1.5, (0.9, 0.6, 0.4), (d(20), 0, d(-35)), "amber"), (2.0, (0.2, -0.6, 0), (0, d(20), d(-5)), "clear"), (1.2, (-1.2, -1.1, 0.5), (0, 0, d(70)), "amber"), (1.4, (1.5, -0.9, 0), (d(15), 0, d(40)), "teal")]):
            capsule(r, P[m], L, 0.32, pos, rot)


STORE = {  # name -> (variant, composition, camera distance, y offset of look-at: negative pushes the art lower, leaving the top third calm)
    1: ("light", "mark", 13, 1.5), 2: ("dark", 1, 11.5, 1.3), 3: ("light", 2, 9.5, 1.2), 4: ("dark", 3, 11, 1.4), 5: ("light", 4, 9.5, 1.2)}

reset()
if kind == "hero":
    variant = A[1]
    P = palette(variant); r = rig(); hero(P, r)
    W, H, S = (400, 400, 24) if preview else (1080, 1080, 160)
    world(variant); studio(variant)
    camera((0, -8.2, 0), (0, 0, 0)); render_setup(W, H, S)
    render_still(os.path.join(OUT, f"hero-{variant}{'-preview' if preview else ''}.png"))
    if not preview: save_blend(f"hero-{variant}")
elif kind == "shape":
    n, variant = int(A[1]), A[2]
    P = palette(variant); r = rig(); shapes(n, P, r)
    SC, X = {1: (0.8, 1.0), 3: (0.7, 1.2), 6: (0.75, 1.1)}.get(n, (1.0, 1.2))
    r.scale, r.location.x = (SC, SC, SC), X  # subject right of centre: left half is for the OG headline
    world(variant); studio(variant)
    camera((0, -14, 0), (0, 0, 0), lens=85)
    W, H, S = (480, 252, 24) if preview else (1200, 630, 128)
    sc = render_setup(W, H, S, transparent=False)
    sc.render.film_transparent = False
    tk = tokens(variant)
    render_still(os.path.join(OUT, f"shape-{n}-{variant}{'-preview' if preview else ''}.png"))
elif kind == "store":
    plat, n = A[1], int(A[2])
    if plat == "feature":  # Play feature graphic 1024x500, dark, mark + shapes
        n = 0; variant, comp, dist, yo = "dark", "mark", 17, 0
    else:
        variant, comp, dist, yo = STORE[n]
    P = palette(variant)
    if comp == "mark":
        tk = tokens(variant); L = variant == "light"
        root, _, _ = build_mark(glass("dome", tk["brand"], rough=0.2 if L else 0.3, ior=1.5, absorb=1.3 if L else 1.2), glass("wave", tk["accent"], rough=0.02, absorb=1.6 if L else 1.0))
        root.rotation_euler.z = d(-14)
        if plat == "feature":
            root.location.x = -2.6
            r = rig(); r.location.x = 3.4; shapes(1, P, r)
    else:
        r = rig(); shapes(comp, P, r)
        if plat == "ios" or plat == "android": pass
    world(variant); studio(variant)
    size = {"ios": (1320, 2868), "android": (1080, 1920), "feature": (1024, 500)}[plat]
    if preview: size = (size[0] // 4, size[1] // 4)
    camera((0, -dist, yo), (0, 0, yo), lens=85)
    sc = render_setup(*size, samples=24 if preview else 64, transparent=False)
    sc.render.film_transparent = False
    if variant == "light": shadow_plane(-2.3)
    render_still(os.path.join(OUT, f"store-{plat}-{n}{'-preview' if preview else ''}.png"))
