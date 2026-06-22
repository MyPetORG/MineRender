#!/usr/bin/env python3
"""
Block-entity geometry extractor for the **26.x-era** Minecraft client.

extract.py handles the ≤1.21.x era (geometry inline in a block-entity renderer, transform inline as
poseStack ops in render()). 26.x reorganised all of that; this tool follows the new shape:

  - INDIRECTION   geometry is registered by layer name in `LayerDefinitions.createRoots()` as
                  `result.put(ModelLayers.X, SomeModel.createXxx())` — block-entity statues reuse the
                  live MOB model. We resolve a ModelLayers name -> (model class, method).
  - NESTING       parts form a tree (root -> body -> head/arms ...). Each part's PartPose offset and
                  uniform .scaled() compose down the tree; with no PartPose ROTATION (true for the
                  targets below) this bakes exactly into axis-aligned boxes.
  - addBox forms  besides `texOffs(u,v).addBox(x,y,z,w,h,d)`, 26.x models also use named boxes
                  `addBox("name", x,y,z,w,h,d)` and inline-UV boxes `addBox("name", x,y,z,w,h,d,u,v)`.
  - TRANSFORM     moved out of render(); for the copper golem statue it's the renderer's
                  `new Matrix4f().translation(...)` + the model's `setupAnim` (`root.zRot = PI`); the
                  dragon head is a skull and reuses the skull transform.

Geometry is still CubeListBuilder.addBox, so the box-UV unwrap + number parsing come from extract.py.

Covered: copper golem statue (8 variants), ender dragon head. NOT yet covered (documented TODOs):
  - PartPose ROTATION on a nested part (piglin ears, dragon would-be poses) needs nested groups in the
    entity model, not offset/scale baking;
  - `.mirror(true/false)` UV mirroring (affects only the dragon's two tiny side "scale" boxes);
  - helper-method following (`PiglinModel.addHead(mesh)`), so the piglin keeps its skull-box approx.

Usage: python3 extract_new_era.py <decompiled-26.x-client-src>   (e.g. /tmp/mc262/src)
"""
import re
import os
import sys

import extract  # NUM, TEXOFFS, f, face_uvs, parse_partpose, split_top_commas, method_body, emit

CLIENT = "net/minecraft/client"

# Each target: the ModelLayers name to resolve to geometry, the output model name, and how to derive
# the placement transform ("matrix+setupanim" parses the renderer Matrix4f + statue setupAnim flip;
# "skull" reuses the standard skull transform t(8,0,8)·scale(-1,-1,1)).
NEW_ERA_TARGETS = [
    {
        "name": "copper_golem_statue",
        "layer": "COPPER_GOLEM",
        "transform": "matrix+setupanim",
        "renderer": "renderer/blockentity/CopperGolemStatueBlockRenderer.java",
        "anim_model": "model/object/statue/CopperGolemStatueModel.java",
    },
    {
        "name": "dragon_head",
        "layer": "DRAGON_SKULL",
        "transform": "skull",
    },
]


def read(src, rel):
    p = os.path.join(src, CLIENT, rel)
    return open(p).read() if os.path.exists(p) else None


def resolve_layer_geometry(src, layer_const):
    """LayerDefinitions.createRoots(): ModelLayers.<X> -> <Class>.<method>(); resolve class -> file."""
    text = read(src, "model/geom/LayerDefinitions.java")
    m = re.search(r"ModelLayers\." + layer_const + r"\s*,\s*(\w+)\.(\w+)\(", text)
    if not m:
        raise SystemExit(f"no LayerDefinitions mapping for ModelLayers.{layer_const}")
    cls, method = m.group(1), m.group(2)
    im = re.search(r"import\s+net\.minecraft\.client\.([\w.]+\." + cls + r");", text)
    if not im:
        raise SystemExit(f"no import for {cls} in LayerDefinitions")
    return im.group(1).replace(".", "/") + ".java", method


def parse_box(seg, start, tex):
    """Parse one .addBox(...) at `start` into a cube dict (UNSCALED, origin = local addBox xyz), or
    None. Handles a leading "name" string and an optional inline (texU,texV) after the 6 dims."""
    k = start + len(".addBox(") - 1  # at '('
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
    if args and args[0].strip().startswith('"'):  # named box: drop the name
        args = args[1:]
    nums = []
    for a in args:
        nm = re.fullmatch(extract.NUM, a.strip())
        if not nm:  # stop at CubeDeformation / EnumSet / etc.
            break
        nums.append(float(nm.group(1)))
    if len(nums) < 6:
        return None
    x, y, z, w, h, d = nums[:6]
    u, v = (nums[6], nums[7]) if len(nums) >= 8 else tex  # inline UV overrides texOffs
    return {
        "origin": [x, y, z],
        "size": [w, h, d],
        "uv": {k2: [extract.f(n) for n in r] for k2, r in extract.face_uvs(u, v, w, h, d).items()},
    }


def parse_builder(seg, off, scale):
    """Walk a CubeListBuilder chain in order; bake each box by the accumulated (off, uniform scale)."""
    cubes = []
    tex = (0.0, 0.0)
    for m in re.finditer(r"\.texOffs\(|\.addBox\(", seg):
        if seg[m.start() :].startswith(".texOffs("):
            tm = extract.TEXOFFS.match(seg, m.start())
            if tm:
                tex = (float(tm.group(1)), float(tm.group(2)))
            continue
        box = parse_box(seg, m.start(), tex)
        if not box:
            continue
        x, y, z = box["origin"]
        w, h, d = box["size"]
        box["origin"] = [extract.f(off[i] + scale * c) for i, c in enumerate((x, y, z))]
        box["size"] = [extract.f(w * scale), extract.f(h * scale), extract.f(d * scale)]
        cubes.append(box)
    return cubes


def parse_geometry(src, model_rel, method):
    """Parse a createXxxLayer whose parts nest into a tree, composing PartPose offset + .scaled().
    Returns (cubes, (tw, th)). Warns on any PartPose rotation (not representable by box baking)."""
    body = extract.method_body(read(src, model_rel), method)
    sm = re.search(r"LayerDefinition\.create\([^,]+,\s*(\d+)\s*,\s*(\d+)\)", body)
    size = (int(sm.group(1)), int(sm.group(2))) if sm else (64, 64)

    tf = {}  # part var -> (accumulated_offset, accumulated_scale)
    rm = re.search(r"(\w+)\s*=\s*\w+\.getRoot\(\)", body)
    if rm:
        tf[rm.group(1)] = ((0.0, 0.0, 0.0), 1.0)

    cubes = []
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
        off, rot, ppstart = extract.parse_partpose(inner)
        if any(abs(r) > 1e-6 for r in rot):
            print(f"  WARN: PartPose rotation on a nested part is not baked (needs nested groups)")
        tail = inner[ppstart:] if ppstart is not None else inner
        sc_m = re.search(r"\.scaled\(\s*" + extract.NUM, tail)
        scale = float(sc_m.group(1)) if sc_m else 1.0
        p_off, p_scale = tf.get(recv, ((0.0, 0.0, 0.0), 1.0))
        my_off = tuple(p_off[i] + p_scale * off[i] for i in range(3))
        my_scale = p_scale * scale
        if assigned:
            tf[assigned] = (my_off, my_scale)
        builder = inner[:ppstart] if ppstart is not None else inner
        cubes.extend(parse_builder(builder, my_off, my_scale))
    return cubes, size


def derive_transform(src, target):
    """Return the placement transform ops for a target (printed for the registry; transforms are
    stable + hand-kept there, like extract.py's). 'skull' reuses t(8,0,8)·scale(-1,-1,1)."""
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
        ops.append(["s", -1, -1, 1])  # zRot = PI == 180° about Z == scale(-1,-1,1)
    return ops


def main():
    src = sys.argv[1]
    outdir = os.path.join(os.path.dirname(__file__), "../../src/renderers/model/tileEntities/generated")
    for t in NEW_ERA_TARGETS:
        model_rel, method = resolve_layer_geometry(src, t["layer"])
        cubes, size = parse_geometry(src, model_rel, method)
        ops = derive_transform(src, t)
        # The transforms flip Y (scale(.,-1,.)); compensate side-face V like extract.py.
        if any(op[0] == "s" and op[2] < 0 for op in ops):
            for c in cubes:
                for face in ("left", "right", "front", "back"):
                    c["uv"][face][1], c["uv"][face][3] = c["uv"][face][3], c["uv"][face][1]
        with open(os.path.join(outdir, f"{t['name']}.ts"), "w") as fh:
            fh.write(extract.emit(t["name"], cubes, [], size))
        ops_ts = str(ops).replace("'", "")
        print(f"{t['name']}: {model_rel}::{method} -> {len(cubes)} cubes (tex {size[0]}x{size[1]})")
        print(f"  transform (for registry): {ops_ts}")


if __name__ == "__main__":
    main()
