#!/usr/bin/env python3
"""
PROTOTYPE — extract block-entity geometry from the 26.x-era Minecraft client.

The 1.20.1-era extractor (extract.py) assumes geometry lives inline in a block-entity renderer and
the transform is inline poseStack.translate/scale in render(). 26.x reorganised all of that, so this
prototype follows the new shape end-to-end, demonstrated on the **copper golem statue** (a new 26.2
block entity that extract.py cannot read):

  1. INDIRECTION  — geometry is registered by layer name in LayerDefinitions.createRoots() as
                    `result.put(ModelLayers.COPPER_GOLEM, CopperGolemModel.createBodyLayer())`. So the
                    statue reuses the live mob's model; we resolve the layer -> (class, method).
  2. NESTING      — the model is a tree (root -> body -> head/arms, root -> legs). Parent PartPose
                    offsets accumulate down the tree (the standing pose has no rotations, so summing
                    offsets is exact; rotated poses would need full matrix composition — TODO).
  3. NEW TRANSFORM— the poseStack transform moved into the renderer's Matrix4f
                    (`new Matrix4f().translation(0.5,0,0.5).rotate(facing)`) plus the model's
                    setupAnim field writes (`this.root.zRot = Math.PI` == the entity flip).

Geometry is still CubeListBuilder.addBox, so the box-UV unwrap + builder parser are reused verbatim
from extract.py.

Usage: python3 extract_new_era.py <decompiled-26.x-client-src>   (e.g. /tmp/mc262/src)
"""
import re
import os
import sys

import extract  # reuse: NUM, f, face_uvs, parse_builder, parse_partpose, method_body, emit

CLIENT = "net/minecraft/client"


def read(src, rel):
    p = os.path.join(src, CLIENT, rel)
    return open(p).read() if os.path.exists(p) else None


def resolve_layer_geometry(src, layer_const):
    """LayerDefinitions.createRoots() maps ModelLayers.<X> -> <Class>.<method>(). Resolve the class to
    its source file via the import. Returns (model_rel_path, method)."""
    text = read(src, "model/geom/LayerDefinitions.java")
    m = re.search(r"ModelLayers\." + layer_const + r"\s*,\s*(\w+)\.(\w+)\(", text)
    if not m:
        raise SystemExit(f"no LayerDefinitions mapping for ModelLayers.{layer_const}")
    cls, method = m.group(1), m.group(2)
    im = re.search(r"import\s+net\.minecraft\.client\.([\w.]+\." + cls + r");", text)
    if not im:
        raise SystemExit(f"no import for {cls} in LayerDefinitions")
    return im.group(1).replace(".", "/") + ".java", method


def parse_nested_geometry(src, model_rel, method):
    """Parse a createXxxLayer whose parts form a TREE, accumulating parent offsets. Returns
    (cubes, (tex_w, tex_h)). Offsets only (standing pose has no PartPose rotations)."""
    body = extract.method_body(read(src, model_rel), method)
    sm = re.search(r"LayerDefinition\.create\([^,]+,\s*(\d+)\s*,\s*(\d+)\)", body)
    tw, th = (int(sm.group(1)), int(sm.group(2))) if sm else (64, 64)

    abs_off = {}  # part-variable -> accumulated (x, y, z)
    rm = re.search(r"(\w+)\s*=\s*\w+\.getRoot\(\)", body)
    if rm:
        abs_off[rm.group(1)] = (0.0, 0.0, 0.0)

    cubes = []
    for m in re.finditer(r"(\w+)\.addOrReplaceChild\(", body):
        recv = m.group(1)  # parent part the child is attached to
        am = re.search(r"(\w+)\s*=\s*$", body[: m.start()])  # `PartDefinition <var> =` before recv
        assigned = am.group(1) if am else None
        # balanced extraction of the call's arguments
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
        off, _rot, ppstart = extract.parse_partpose(inner)
        parent = abs_off.get(recv, (0.0, 0.0, 0.0))
        my = (parent[0] + off[0], parent[1] + off[1], parent[2] + off[2])
        if assigned:
            abs_off[assigned] = my
        builder = inner[:ppstart] if ppstart is not None else inner
        cubes.extend(extract.parse_builder(builder, my))
    return cubes, (tw, th)


def parse_new_transform(src, renderer_rel, statue_model_rel):
    """Reconstruct the block transform from its new homes: the renderer's Matrix4f translation and
    the statue model's setupAnim root flip. Facing rotation is excluded (default orientation)."""
    ops = []
    rtext = read(src, renderer_rel) or ""
    tm = re.search(r"\.translation\(\s*" + r",\s*".join([extract.NUM] * 3), rtext)
    if tm:
        ops.append(["t"] + [extract.f(float(tm.group(i)) * 16) for i in (1, 2, 3)])
    mtext = read(src, statue_model_rel) or ""
    zm = re.search(r"this\.root\.zRot\s*=\s*([^;]+);", mtext)
    if zm and "Math.PI" in zm.group(1) and "/" not in zm.group(1):
        ops.append(["s", -1, -1, 1])  # zRot = PI is a 180° turn about Z == scale(-1,-1,1)
    return ops


def main():
    src = sys.argv[1]
    name = "copper_golem_statue"
    model_rel, method = resolve_layer_geometry(src, "COPPER_GOLEM")
    print(f"layer COPPER_GOLEM -> {model_rel} :: {method}")
    cubes, size = parse_nested_geometry(src, model_rel, method)
    ops = parse_new_transform(
        src,
        "renderer/blockentity/CopperGolemStatueBlockRenderer.java",
        "model/object/statue/CopperGolemStatueModel.java",
    )
    # The transform flips Y (scale(-1,-1,1)); compensate the side faces' V like extract.py does.
    if any(op[0] == "s" and op[2] < 0 for op in ops):
        for c in cubes:
            for face in ("left", "right", "front", "back"):
                uv = c["uv"][face]
                uv[1], uv[3] = uv[3], uv[1]
    outdir = os.path.join(os.path.dirname(__file__), "../../src/renderers/model/tileEntities/generated")
    with open(os.path.join(outdir, f"{name}.ts"), "w") as fh:
        fh.write(extract.emit(name, cubes, [], size))
    print(f"{name}: {len(cubes)} cubes (tex {size[0]}x{size[1]}) -> generated/{name}.ts")
    print(f"transform (paste into registry): {str(ops).replace(chr(39), '')}")


if __name__ == "__main__":
    main()
