#!/usr/bin/env python3
"""
Block-entity geometry extractor for the **26.x-era** Minecraft client.

extract.py handles the ≤1.21.x era (geometry inline in a block-entity renderer, transform inline as
poseStack ops in render()). 26.x reorganised all of that; this tool follows the new shape. Geometry
is still CubeListBuilder.addBox (NOT data-driven), so the box-UV unwrap + number parsing are reused
from extract.py; only the surrounding structure changed:

  - INDIRECTION   geometry is registered by layer name in `LayerDefinitions.createRoots()` as
                  `result.put(ModelLayers.X, SomeModel.createXxx())`, sometimes via a local and/or a
                  `LayerDefinition.create(SomeModel.createXxx(), w, h)` wrapper. We resolve all three.
  - HELPER        a create method may just delegate to a static helper that fills the mesh
                  (`PiglinModel.addHead(g, mesh)`); we follow it to wherever it's defined.
  - NESTING       parts form a tree (root→body→head/ears...). PartPose offset + uniform .scaled()
                  compose down the tree and bake into axis-aligned boxes; a part with a PartPose
                  ROTATION becomes its own group (pivot + rotation), valid while its ancestors aren't
                  themselves rotated (otherwise the transforms wouldn't compose into one group — warned).
  - addBox forms  named `addBox("name", x,y,z,w,h,d)`, inline-UV `addBox("name", ...,u,v)`, and the
                  unnamed `texOffs(u,v).addBox(...)`; `.mirror(true/false)` toggles per-box UV mirror.
  - TRANSFORM     moved out of render(); the copper golem statue uses the renderer's
                  `Matrix4f().translation(...)` + the model's `setupAnim` flip; skull heads reuse the
                  skull transform.

Usage: python3 extract_new_era.py <decompiled-26.x-client-src>   (e.g. /tmp/mc262/src)
"""
import re
import os
import sys

import extract  # NUM, TEXOFFS, f, face_uvs, parse_partpose, split_top_commas, method_body, emit

CLIENT = "net/minecraft/client"

# Each target: the ModelLayers name to resolve to geometry, the output model name, and how the
# placement transform is derived ("matrix+setupanim" parses the renderer Matrix4f + statue setupAnim
# flip; "skull" reuses the standard skull transform t(8,0,8)·scale(-1,-1,1)).
NEW_ERA_TARGETS = [
    {
        "name": "copper_golem_statue",
        "layer": "COPPER_GOLEM",
        "transform": "matrix+setupanim",
        "renderer": "renderer/blockentity/CopperGolemStatueBlockRenderer.java",
        "anim_model": "model/object/statue/CopperGolemStatueModel.java",
    },
    {"name": "dragon_head", "layer": "DRAGON_SKULL", "transform": "skull"},
    {"name": "piglin_head", "layer": "PIGLIN_HEAD", "transform": "skull"},
]


def read(src, rel):
    p = os.path.join(src, CLIENT, rel)
    return open(p).read() if os.path.exists(p) else None


def resolve_layer_geometry(src, layer_const):
    """LayerDefinitions.createRoots(): ModelLayers.<X> -> <Class>.<method>(), possibly via a local and
    a `LayerDefinition.create(<Class>.<method>(), w, h)` wrapper. Resolve to (model_rel_path, method)."""
    text = read(src, "model/geom/LayerDefinitions.java")
    m = re.search(r"ModelLayers\." + layer_const + r"\s*,\s*([\w.]+\(\)|\w+)\s*\)", text)
    if not m:
        raise SystemExit(f"no LayerDefinitions mapping for ModelLayers.{layer_const}")
    expr = m.group(1)
    if re.fullmatch(r"\w+", expr):  # a local variable -> its definition
        dm = re.search(r"\b" + expr + r"\s*=\s*([^;]+);", text)
        expr = dm.group(1) if dm else expr
    cm = re.search(r"LayerDefinition\.create\(\s*(\w+)\.(\w+)\(\)", expr)  # unwrap create(...) wrapper
    if not cm:
        cm = re.search(r"(\w+)\.(\w+)\(\)", expr)  # bare Class.method()
    cls, method = cm.group(1), cm.group(2)
    im = re.search(r"import\s+net\.minecraft\.client\.([\w.]+\." + cls + r");", text)
    if not im:
        raise SystemExit(f"no import for {cls} in LayerDefinitions")
    return im.group(1).replace(".", "/") + ".java", method


def find_method_body(src, method):
    """Find a static mesh-building helper (e.g. AbstractPiglinModel.addHead) anywhere in the model tree
    and return its body — the receiver class may inherit it from a parent we don't otherwise resolve."""
    root = os.path.join(src, CLIENT, "model")
    for dirpath, _dirs, files in os.walk(root):
        for fn in files:
            if not fn.endswith(".java"):
                continue
            text = open(os.path.join(dirpath, fn)).read()
            if re.search(r"\b" + method + r"\s*\([^)]*MeshDefinition", text):
                body = extract.method_body(text, method)
                if body and "addOrReplaceChild" in body:
                    return body
    return None


def geometry_body(src, model_rel, method):
    """The create method's body — or, if it only delegates to a `Helper.method(..., mesh)` static,
    that helper's body (helper-method following)."""
    body = extract.method_body(read(src, model_rel), method)
    if "addOrReplaceChild" not in body:
        hm = re.search(r"\w+\.(\w+)\([^;]*\bmesh\w*\)", body)
        if hm:
            helper = find_method_body(src, hm.group(1))
            if helper:
                return helper
    return body


def parse_box(seg, start, tex, mirror):
    """Parse one .addBox(...) at `start` into a cube (UNSCALED, local origin), or None. Handles an
    optional leading "name" string and an optional inline (texU,texV) after the 6 dims."""
    k = start + len(".addBox(") - 1
    depth, e = 0, k
    while e < len(seg):
        if seg[e] == "(":
            depth += 1
        elif seg[e] == ")":
            depth -= 1
            if depth == 0:
                break
        e += 1
    args = extract.split_top_commas(seg[k + 1 : e])
    if args and args[0].strip().startswith('"'):
        args = args[1:]
    nums = []
    for a in args:
        nm = re.fullmatch(extract.NUM, a.strip())
        if not nm:
            break
        nums.append(float(nm.group(1)))
    if len(nums) < 6:
        return None
    x, y, z, w, h, d = nums[:6]
    u, v = (nums[6], nums[7]) if len(nums) >= 8 else tex
    box = {
        "origin": [x, y, z],
        "size": [w, h, d],
        "uv": {k2: [extract.f(n) for n in r] for k2, r in extract.face_uvs(u, v, w, h, d).items()},
    }
    if mirror:
        box["mirror"] = True
    return box


def parse_builder(seg, off, scale):
    """Walk a CubeListBuilder chain in order, baking each box by (off, uniform scale) and tracking the
    `.mirror(true/false)` toggle (buildEntityCube reflects a cube's U extent when its mirror is set)."""
    cubes = []
    tex = (0.0, 0.0)
    mirror = False
    for m in re.finditer(r"\.texOffs\(|\.addBox\(|\.mirror\(", seg):
        tok = seg[m.start() :]
        if tok.startswith(".texOffs("):
            tm = extract.TEXOFFS.match(seg, m.start())
            if tm:
                tex = (float(tm.group(1)), float(tm.group(2)))
        elif tok.startswith(".mirror("):
            mm = re.match(r"\.mirror\(\s*(true|false)", tok)
            mirror = bool(mm) and mm.group(1) == "true"
        else:
            box = parse_box(seg, m.start(), tex, mirror)
            if not box:
                continue
            x, y, z = box["origin"]
            w, h, d = box["size"]
            box["origin"] = [extract.f(off[i] + scale * c) for i, c in enumerate((x, y, z))]
            box["size"] = [extract.f(w * scale), extract.f(h * scale), extract.f(d * scale)]
            cubes.append(box)
    return cubes


def parse_geometry(src, model_rel, method):
    """Parse a create method (following a mesh helper if needed). Returns (main_cubes, extra_groups,
    size): non-rotated parts bake into main_cubes; a part with a PartPose rotation becomes its own
    group {name, pivot, rotation, cubes}. PartPose offset + uniform .scaled() compose down the tree."""
    body = geometry_body(src, model_rel, method)
    sm = re.search(r"LayerDefinition\.create\([^,]+,\s*(\d+)\s*,\s*(\d+)\)", body)
    size = (int(sm.group(1)), int(sm.group(2))) if sm else (64, 64)

    tf = {}  # part var -> (accumulated_offset, accumulated_scale, has_rotated_ancestor)
    rm = re.search(r"(\w+)\s*=\s*\w+\.getRoot\(\)", body)
    if rm:
        tf[rm.group(1)] = ((0.0, 0.0, 0.0), 1.0, False)

    main_cubes, extra_groups = [], []
    for m in re.finditer(r"(\w+)\.addOrReplaceChild\(", body):
        recv = m.group(1)
        am = re.search(r"(\w+)\s*=\s*$", body[: m.start()])
        assigned = am.group(1) if am else None
        k = body.index("(", m.start())
        depth, e = 0, k
        while e < len(body):
            if body[e] == "(":
                depth += 1
            elif body[e] == ")":
                depth -= 1
                if depth == 0:
                    break
            e += 1
        inner = body[k + 1 : e]
        name_m = re.match(r'\s*"?(\w+)"?', inner)
        part = name_m.group(1) if name_m else "part"
        off, rot, ppstart = extract.parse_partpose(inner)
        tail = inner[ppstart:] if ppstart is not None else inner
        sc_m = re.search(r"\.scaled\(\s*" + extract.NUM, tail)
        scale = float(sc_m.group(1)) if sc_m else 1.0
        p_off, p_scale, p_rot = tf.get(recv, ((0.0, 0.0, 0.0), 1.0, False))
        my_off = tuple(p_off[i] + p_scale * off[i] for i in range(3))
        my_scale = p_scale * scale
        rotated = any(abs(r) > 1e-6 for r in rot)
        if assigned:
            tf[assigned] = (my_off, my_scale, p_rot or rotated)
        cubes = parse_builder(inner[:ppstart] if ppstart is not None else inner, my_off, my_scale)
        if rotated:
            if p_rot:
                print(f"  WARN: {part} is rotated under a rotated parent — needs nested groups")
            extra_groups.append(
                {"name": part, "pivot": [extract.f(o) for o in my_off], "rotation": rot, "cubes": cubes}
            )
        else:
            main_cubes.extend(cubes)
    return main_cubes, extra_groups, size


def derive_transform(src, target):
    """Placement transform ops for a target. 'skull' reuses t(8,0,8)·scale(-1,-1,1); 'matrix+setupanim'
    reads the renderer Matrix4f translation + the statue model's setupAnim root flip."""
    if target["transform"] == "skull":
        return [["t", 8, 0, 8], ["s", -1, -1, 1]]
    ops = []
    rtext = read(src, target["renderer"]) or ""
    tm = re.search(r"\.translation\(\s*" + r",\s*".join([extract.NUM] * 3), rtext)
    if tm:
        ops.append(["t"] + [extract.f(float(tm.group(i)) * 16) for i in (1, 2, 3)])
    atext = read(src, target["anim_model"]) or ""
    zm = re.search(r"this\.root\.zRot\s*=\s*([^;]+);", atext)
    if zm and "Math.PI" in zm.group(1) and "/" not in zm.group(1):
        ops.append(["s", -1, -1, 1])
    return ops


def main():
    src = sys.argv[1]
    outdir = os.path.join(os.path.dirname(__file__), "../../src/renderers/model/tileEntities/generated")
    for t in NEW_ERA_TARGETS:
        model_rel, method = resolve_layer_geometry(src, t["layer"])
        main_cubes, extra_groups, size = parse_geometry(src, model_rel, method)
        ops = derive_transform(src, t)
        # The transforms flip Y (scale(.,-1,.)); compensate side-face V like extract.py, for every cube.
        if any(op[0] == "s" and op[2] < 0 for op in ops):
            for c in main_cubes + [c for g in extra_groups for c in g["cubes"]]:
                for face in ("left", "right", "front", "back"):
                    c["uv"][face][1], c["uv"][face][3] = c["uv"][face][3], c["uv"][face][1]
        with open(os.path.join(outdir, f"{t['name']}.ts"), "w") as fh:
            fh.write(extract.emit(t["name"], main_cubes, extra_groups, size))
        n = len(main_cubes) + sum(len(g["cubes"]) for g in extra_groups)
        rot = f", {len(extra_groups)} rotated" if extra_groups else ""
        print(f"{t['name']}: {model_rel}::{method} -> {n} cubes (tex {size[0]}x{size[1]}){rot}")
        print(f"  transform (for registry): {str(ops).replace(chr(39), '')}")


if __name__ == "__main__":
    main()
