"""Shared helpers for the Ada Blender scenes (Blender 5.x, headless).

Everything visual is derived from the repo, nothing is hand-typed:
  * colors come from apps/web/src/styles/build/tokens.css (so a palette change = re-render),
  * the logo geometry comes from packages/shared/src/brand-logo.ts (so `pnpm rename-brand` = re-render).
Run scripts as:  blender -b -P tools/blender/<script>.py -- <args>
"""
import math
import os
import re
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.environ.get("ADA_3D_OUT", os.path.join(ROOT, ".tmp", "visual-3d", "renders"))


def argv():
    a = sys.argv
    return a[a.index("--") + 1 :] if "--" in a else []


# ---------------------------------------------------------------- tokens
def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(_srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4))


def tokens(variant):
    """variant: 'light' | 'dark' -> {name: '#RRGGBB'} for --ada-* tokens."""
    css = open(os.path.join(ROOT, "apps/web/src/styles/build/tokens.css")).read()
    if variant == "light":
        block = css[css.index(":root {") :].split("}", 1)[0]
    else:
        block = css[css.index("[data-theme='dark'] {") :].split("}", 1)[0]
    return dict(re.findall(r"--ada-([\w-]+):\s*(#[0-9A-Fa-f]{6})\s*;", block))


# ---------------------------------------------------------------- logo geometry
def logo_paths():
    ts = open(os.path.join(ROOT, "packages/shared/src/brand-logo.ts")).read()
    dome = re.search(r'dome:\s*"([^"]+)"', ts).group(1)
    wave = re.search(r'wave:\s*"([^"]+)"', ts).group(1)
    return dome, wave


def _parse(d):
    """Absolute M/L/H/V/C/Z path -> (anchors [(co, hl, hr)], closed). Straight segments get collinear handles."""
    toks = re.findall(r"[MLHVCZ]|-?\d+\.?\d*", d)
    pts, i, cur, closed = [], 0, None, False

    def anchor(co):
        pts.append([Vector(co), Vector(co), Vector(co)])

    while i < len(toks):
        c = toks[i]
        i += 1
        if c == "M":
            cur = (float(toks[i]), float(toks[i + 1]))
            i += 2
            anchor(cur)
        elif c in "LHV":
            if c == "L":
                cur = (float(toks[i]), float(toks[i + 1]))
                i += 2
            elif c == "H":
                cur = (float(toks[i]), cur[1])
                i += 1
            else:
                cur = (cur[0], float(toks[i]))
                i += 1
            anchor(cur)
        elif c == "C":
            v = [float(x) for x in toks[i : i + 6]]
            i += 6
            pts[-1][2] = Vector((v[0], v[1]))
            anchor((v[4], v[5]))
            pts[-1][1] = Vector((v[2], v[3]))
            cur = (v[4], v[5])
        elif c == "Z":
            closed = True
    return pts, closed


def _to_world(v):
    # design space 512 (y down) -> metres-ish, centred on the symbol bbox (x 29..483, y 152..499)
    return Vector(((v.x - 256) / 100.0, -(v.y - 325) / 100.0, 0.0))


def path_curve(d, name, depth=0.0, bevel=0.0):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D" if bevel else "2D"
    cu.resolution_u = 24
    pts, closed = _parse(d)
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(pts) - 1)
    for bp, (co, hl, hr) in zip(sp.bezier_points, pts):
        bp.handle_left_type = bp.handle_right_type = "FREE"
        bp.co, bp.handle_left, bp.handle_right = _to_world(co), _to_world(hl), _to_world(hr)
    sp.use_cyclic_u = closed
    if bevel:
        cu.bevel_depth = bevel
        cu.bevel_resolution = 14
        cu.use_fill_caps = True
    else:
        cu.extrude = depth
        cu.fill_mode = "BOTH"
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    return ob


def to_mesh(ob):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)  # weld cap/side seams so the boolean sees a closed solid
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def bevel_smooth(ob, width, segments=6):
    m = ob.modifiers.new("bevel", "BEVEL")
    m.width, m.segments, m.limit_method = width, segments, "ANGLE"
    m.angle_limit = math.radians(35)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.shade_smooth()


def build_mark(dome_mat, wave_mat, depth=0.19, bevel=0.03, tube=0.19):
    """The Ada symbol as a glass solid: extruded dome with the wave's gap cut out, plus the wave as a glass tube."""
    dome_d, wave_d = logo_paths()
    dome = to_mesh(path_curve(dome_d, "dome", depth=depth))
    dome.location.z = 0.0
    cutter = to_mesh(path_curve(wave_d, "cutter", bevel=max(0.35, depth + 0.12)))
    bool_ = dome.modifiers.new("gap", "BOOLEAN")
    bool_.operation, bool_.object, bool_.solver = "DIFFERENCE", cutter, "EXACT"
    bpy.context.view_layer.objects.active = dome
    bpy.ops.object.modifier_apply(modifier=bool_.name)
    bpy.data.objects.remove(cutter)
    bevel_smooth(dome, bevel, segments=10)
    wave = to_mesh(path_curve(wave_d, "wave", bevel=tube))
    bpy.ops.object.shade_smooth()
    for o, mat in ((dome, dome_mat), (wave, wave_mat)):
        o.data.materials.clear()
        o.data.materials.append(mat)
    root = bpy.data.objects.new("mark", None)
    bpy.context.collection.objects.link(root)
    for o in (dome, wave):
        o.parent = root
    root.rotation_euler = (math.pi / 2, 0, 0)  # symbol plane faces the camera on -Y
    return root, dome, wave


# ---------------------------------------------------------------- materials
def glass(name, color_hex, rough=0.04, ior=1.45, alpha_tint=1.0, absorb=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    r, g, bl = hex_rgb(color_hex)
    b.inputs["Base Color"].default_value = (r, g, bl, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["IOR"].default_value = ior
    b.inputs["Transmission Weight"].default_value = alpha_tint
    b.inputs["Coat Weight"].default_value = 0.6
    b.inputs["Coat Roughness"].default_value = 0.02
    b.inputs["Specular IOR Level"].default_value = 0.8
    if absorb:  # volume tint: thick parts go deeper in colour, like real coloured glass
        nt = m.node_tree
        v = nt.nodes.new("ShaderNodeVolumeAbsorption")
        v.inputs["Color"].default_value = (r, g, bl, 1)
        v.inputs["Density"].default_value = absorb
        nt.links.new(v.outputs["Volume"], nt.nodes["Material Output"].inputs["Volume"])
    return m


def glow(name, color_hex, strength=2.2, rough=0.06):
    """Luminous accent: coloured emission under a clear coat (reads as lit neon-in-glass, never muddy brown)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    c = (*hex_rgb(color_hex), 1)
    b.inputs["Base Color"].default_value = c
    b.inputs["Roughness"].default_value = rough
    b.inputs["Emission Color"].default_value = c
    b.inputs["Emission Strength"].default_value = strength
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Coat Roughness"].default_value = 0.02
    return m


def lacquer(name, color_hex, rough=0.16, top_hex=None):
    """Polished white porcelain / black obsidian: pure body colour under a mirror clear coat."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*hex_rgb(color_hex), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Coat Roughness"].default_value = 0.025
    b.inputs["Specular IOR Level"].default_value = 0.6
    if top_hex:  # vertical body-colour gradient (object space y: dome spans -0.27 .. 1.73) so the flat face has depth
        nt = m.node_tree
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = -0.27, 1.73
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = (*hex_rgb(color_hex), 1)
        ramp.color_ramp.elements[1].color = (*hex_rgb(top_hex), 1)
        nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Y"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    return m


def solid(name, color_hex, rough=0.25, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*hex_rgb(color_hex), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    return m


# ---------------------------------------------------------------- scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def world(variant, bg_hex=None, strength=1.0):
    """Studio world. Camera rays see the pure token background (white / black); every other ray sees a dim flat
    environment, so the lighting stays soft while the backdrop is never grey."""
    sc = bpy.context.scene
    w = bpy.data.worlds.new("studio")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    tk = tokens(variant)
    cam = nt.nodes.new("ShaderNodeBackground")
    cam.inputs["Color"].default_value = (*hex_rgb(bg_hex or tk["bg"]), 1)
    env = nt.nodes.new("ShaderNodeBackground")
    env.inputs["Color"].default_value = (*hex_rgb(tk["bg"]), 1)
    env.inputs["Strength"].default_value = (0.55 if variant == "light" else 0.05) * strength
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(env.outputs["Background"], mix.inputs[1])
    nt.links.new(cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    sc.world = w


def softbox(name, loc, size, power, rot=(0, 0, 0), color=(1, 1, 1), shape="RECTANGLE"):
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = shape
    if shape == "RECTANGLE":
        ld.size, ld.size_y = size
    else:
        ld.size = size
    ld.energy = power
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def point_at(ob, target=(0, 0, 0)):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def studio(variant, power=1.0):
    """Key softbox top-front, two vertical strips left/right (long glass highlights), warm kicker behind."""
    k = 1.0 if variant == "light" else 0.9
    for name, loc, size, pw in (
        ("key", (0, -6, 6), (7, 5), 900),
        ("stripL", (-6.5, -2.5, 1), (1.3, 8), 1100),
        ("stripR", (6.5, -2.5, 1), (1.3, 8), 1100),
        ("rim", (0, 6, -2), (9, 1.2), 500),
    ):
        ob = softbox(name, loc, size, pw * k * power)
        point_at(ob)


def camera(loc, target=(0, 0, 0), lens=85, ortho=None):
    cd = bpy.data.cameras.new("cam")
    cd.lens = lens
    cd.clip_end = 200
    cd.sensor_fit = "HORIZONTAL"  # same horizontal framing for square, landscape and portrait renders
    if ortho:
        cd.type, cd.ortho_scale = "ORTHO", ortho
    cam = bpy.data.objects.new("cam", cd)
    bpy.context.collection.objects.link(cam)
    cam.location = loc
    point_at(cam, target)
    bpy.context.scene.camera = cam
    return cam


def render_setup(w, h, samples=96, transparent=True, gpu=os.environ.get("ADA_3D_GPU") == "1", denoise=True):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.samples = samples
    cy.use_denoising = denoise
    cy.max_bounces = 16
    cy.transmission_bounces = 16
    cy.glossy_bounces = 6
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.sample_clamp_indirect = 8
    if gpu:
        p = bpy.context.preferences.addons["cycles"].preferences
        p.compute_device_type = "METAL"
        p.get_devices()
        for d in p.devices:
            d.use = d.type == "METAL"
        cy.device = "GPU"
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    r.film_transparent = transparent
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA" if transparent else "RGB"
    r.image_settings.compression = 15
    sc.view_settings.view_transform = "Standard"  # keep pure white as pure white (Filmic/AgX would grey it)
    sc.view_settings.look = "None"
    return sc


def shadow_plane(z, size=40):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z))
    pl = bpy.context.active_object
    pl.is_shadow_catcher = True
    return pl


def render_still(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def save_blend(name):
    d = os.path.join(ROOT, "tools", "blender", "blend")
    os.makedirs(d, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(d, name + ".blend"), compress=True)


# ---------------------------------------------------------------- primitives (all live in "SDF space": y up, +z toward the camera,
# the same axes the web Hero3D shader uses; the rig empty maps them onto Blender's z-up world)
def rig():
    r = bpy.data.objects.new("rig", None)
    bpy.context.collection.objects.link(r)
    r.rotation_euler = (math.pi / 2, 0, 0)
    return r


def _add(op_result, parent, mat, loc, rot):
    ob = bpy.context.active_object
    ob.parent, ob.location, ob.rotation_euler = parent, loc, rot
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


def sphere(parent, mat, r, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=96, ring_count=48)
    return _add(None, parent, mat, loc, rot)


def torus(parent, mat, R, r, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=128, minor_segments=48)
    ob = bpy.context.active_object
    ob.rotation_euler = (math.pi / 2, 0, 0)  # lie in the xy plane of SDF space (hole faces +z) -> after parent rig: faces camera
    bpy.ops.object.transform_apply(rotation=True)
    return _add(None, parent, mat, loc, rot)


def slab(parent, mat, size, rnd, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.active_object
    ob.scale = size
    bpy.ops.object.transform_apply(scale=True)
    bevel_smooth(ob, rnd, segments=12)
    ob.modifiers.clear()
    return _add(None, parent, mat, loc, rot)


def capsule(parent, mat, length, r, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=length, vertices=64)
    ob = bpy.context.active_object
    bevel_smooth(ob, r * 0.98, segments=16)
    ob.rotation_euler = (0, 0, math.pi / 2)
    bpy.ops.object.transform_apply(rotation=True)
    return _add(None, parent, mat, loc, rot)


def ribbon(parent, mat, length, width, thick, twist, bend, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.active_object
    ob.scale = (length, width, thick)
    bpy.ops.object.transform_apply(scale=True)
    sub = ob.modifiers.new("sub", "SUBSURF")
    sub.levels = 0
    # dense along x so the twist is smooth
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(e.verts[0].co.x - e.verts[1].co.x) > 1e-4], cuts=120, use_grid_fill=True)
    bm.to_mesh(ob.data)
    bm.free()
    ob.modifiers.clear()
    t = ob.modifiers.new("twist", "SIMPLE_DEFORM")
    t.deform_method, t.deform_axis, t.angle = "TWIST", "X", math.radians(twist)
    b = ob.modifiers.new("bend", "SIMPLE_DEFORM")
    b.deform_method, b.deform_axis, b.angle = "BEND", "Z", math.radians(bend)
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    bevel_smooth(ob, thick * 0.4, segments=4)
    return _add(None, parent, mat, loc, rot)


def palette(variant):
    tk = tokens(variant)
    L = variant == "light"
    return {
        "teal": glass("teal", tk["brand"], rough=0.15 if L else 0.3, ior=1.5, absorb=0.45 if L else 0.5),
        "amber": glass("amber", tk["accent"], rough=0.03, ior=1.45, absorb=0.7 if L else 0.6),
        "clear": glass("clear", tk["text-1"] if not L else "#FFFFFF", rough=0.28, ior=1.5, absorb=0.0),
        "ink": solid("ink", tk["text-1"], rough=0.18),
    }
