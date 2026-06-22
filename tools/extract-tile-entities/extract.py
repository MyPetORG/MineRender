#!/usr/bin/env python3
"""
Extract block-entity (tile-entity) geometry from a *mapped decompile* of Minecraft and emit it in
MineRender's bundled entity-model format (src/renderers/model/tileEntities/<name>.ts).

Block entities (chest, sign, banner, bell, conduit, decorated pot, bed, shulker box, skulls) have no
geometry in the asset jar — their shapes exist only as `CubeListBuilder.texOffs(...).addBox(...)`
calls in Minecraft's Java client. This parses those builders so the geometry comes from Mojang's
code (versionable, re-runnable) instead of being hand-transcribed.

Usage:
    python3 extract.py <decompiled-mc-src-dir>
e.g. a DecompilerMC output: /tmp/DecompilerMC/src/1.20.1/client

Coordinate model (validated against the hand-authored chest):
  origin = addBox(x,y,z) + accumulated PartPose.offset(...)   (Y-up, no flip)
  size   = addBox(w,h,d)
  per-face UVs use Minecraft's ModelPart.Cube unwrap, mapped to MineRender's
  [left=+x, right=-x, top=+y, bottom=-y, front=+z, back=-z] face order.
"""
import re
import sys
import os

SRC = None  # set from argv

# Each target: the renderer/model class file (under net/minecraft/client/...), the layer-builder
# method to read (the closed/single block form), and the output module name.
TARGETS = [
    ("renderer/blockentity/ChestRenderer.java", "createSingleBodyLayer", "chest"),
    ("renderer/blockentity/ConduitRenderer.java", "createEyeLayer", "conduit_eye"),
    ("renderer/blockentity/BellRenderer.java", "createBodyLayer", "bell"),
    ("renderer/blockentity/DecoratedPotRenderer.java", "createBaseLayer", "decorated_pot"),
    ("renderer/blockentity/BedRenderer.java", "createLayer", "bed"),
    ("model/ShulkerModel.java", "createBodyLayer", "shulker_box"),
    ("renderer/blockentity/SignRenderer.java", "createSignLayer", "sign"),
    ("renderer/blockentity/BannerRenderer.java", "createBodyLayer", "banner"),
]

NUM = r"(-?\d+(?:\.\d+)?)f?"
# addBox may be addBox(x,y,z,w,h,d) or addBox(x,y,z,w,h,d, CubeDeformation) etc; capture first 6.
ADDBOX = re.compile(r"\.addBox\(\s*" + r",\s*".join([NUM] * 6))
TEXOFFS = re.compile(r"\.texOffs\(\s*" + NUM + r",\s*" + NUM + r"\s*\)")
# addOrReplaceChild("name" or CONST, <builder...>, PartPose.<...>)
CHILD = re.compile(r"addOrReplaceChild\(\s*([A-Za-z0-9_\"]+)\s*,", re.S)
OFFSET = re.compile(r"PartPose\.offset(?:AndRotation)?\(\s*" + NUM + r",\s*" + NUM + r",\s*" + NUM)
MESHSIZE = re.compile(r"LayerDefinition\.create\(\s*\w+\s*,\s*(\d+)\s*,\s*(\d+)\s*\)")


def f(x):
    v = float(x)
    return int(v) if v == int(v) else v


def face_uvs(u, v, w, h, d):
    """Minecraft ModelPart.Cube unwrap, returned in MineRender face keys (axis-mapped)."""
    A, B, C, D, E, F = u, u + d, u + d + w, u + d + 2 * w, u + d + w + d, u + d + w + d + w
    P, Q, R = v, v + d, v + d + h
    # MineRender face -> Minecraft Direction rect (normalized x1<x2, y1<y2):
    return {
        "left": [C, Q, E, R],  # +x  EAST
        "right": [A, Q, B, R],  # -x  WEST
        "top": [C, P, D, Q],  # +y  UP   (Mc inverts v; normalized here)
        "bottom": [B, P, C, Q],  # -y  DOWN
        "front": [E, Q, F, R],  # +z  SOUTH
        "back": [B, Q, C, R],  # -z  NORTH
    }


def parse_builder(seg, off):
    """Parse one addOrReplaceChild builder segment into a list of cubes (origin+offset, size, uv)."""
    cubes = []
    # texOffs applies to the addBox that follows it; walk in order.
    tex = (0, 0)
    pos = 0
    for m in re.finditer(r"\.texOffs\(|\.addBox\(", seg):
        if seg[m.start():].startswith(".texOffs("):
            tm = TEXOFFS.match(seg, m.start())
            if tm:
                tex = (float(tm.group(1)), float(tm.group(2)))
        else:
            bm = ADDBOX.match(seg, m.start())
            if not bm:
                continue
            x, y, z, w, h, d = (float(bm.group(i)) for i in range(1, 7))
            ox, oy, oz = off
            cubes.append(
                {
                    "origin": [f(x + ox), f(y + oy), f(z + oz)],
                    "size": [f(w), f(h), f(d)],
                    "uv": {k: [f(n) for n in r] for k, r in face_uvs(tex[0], tex[1], w, h, d).items()},
                }
            )
    return cubes


def extract(path, method):
    text = open(path).read()
    # isolate the method body (brace-match from `<method>(` to its closing brace)
    mi = re.search(r"\b" + re.escape(method) + r"\s*\(", text)
    if not mi:
        return None, None
    i = text.index("{", mi.end())
    depth, j = 0, i
    while j < len(text):
        if text[j] == "{":
            depth += 1
        elif text[j] == "}":
            depth -= 1
            if depth == 0:
                break
        j += 1
    body = text[i : j + 1]
    size_m = MESHSIZE.search(body)
    tw, th = (int(size_m.group(1)), int(size_m.group(2))) if size_m else (64, 64)

    # split into addOrReplaceChild(...) statements (each ends at ");" balanced — approximate by
    # splitting on `partDefinition.addOrReplaceChild` / `.addOrReplaceChild`)
    cubes = []
    for stmt in re.split(r"addOrReplaceChild\(", body)[1:]:
        # builder is everything up to the matching PartPose argument; offset is in the PartPose.
        off = (0.0, 0.0, 0.0)
        om = OFFSET.search(stmt)
        if om:
            off = (float(om.group(1)), float(om.group(2)), float(om.group(3)))
        # builder portion = up to the PartPose
        builder = stmt[: om.start()] if om else stmt
        cubes.extend(parse_builder(builder, off))
    return cubes, (tw, th)


def emit(name, cubes, size):
    lines = [
        f"// src/renderers/model/tileEntities/generated/{name}.ts",
        "// AUTO-GENERATED by tools/extract-tile-entities/extract.py from Minecraft Java model",
        "// builders. Do not edit by hand; re-run the extractor against a mapped decompile.",
        'import type { EntityModelJson } from "../../../../formats/entity";',
        "",
        f"// texture {size[0]}x{size[1]}",
        f"export const {name}Model: EntityModelJson = {{",
        "  groups: [",
        f'    {{ name: "{name}", pivot: [0, 0, 0], cubes: [',
    ]
    for c in cubes:
        uv = c["uv"]
        lines.append(
            "      { origin: %s, size: %s, uv: { top: %s, bottom: %s, left: %s, front: %s, right: %s, back: %s } },"
            % (c["origin"], c["size"], uv["top"], uv["bottom"], uv["left"], uv["front"], uv["right"], uv["back"])
        )
    lines += ["    ] },", "  ],", "};", ""]
    return "\n".join(lines)


def main():
    global SRC
    SRC = sys.argv[1]
    for rel, method, name in TARGETS:
        path = os.path.join(SRC, "net/minecraft/client", rel)
        if not os.path.exists(path):
            print(f"SKIP {name}: {rel} not found")
            continue
        cubes, size = extract(path, method)
        if not cubes:
            print(f"SKIP {name}: method {method} not parsed in {rel}")
            continue
        outdir = os.path.join(
            os.path.dirname(__file__), "../../src/renderers/model/tileEntities/generated"
        )
        os.makedirs(outdir, exist_ok=True)
        with open(os.path.join(outdir, f"{name}.ts"), "w") as fh:
            fh.write(emit(name, cubes, size))
        print(f"{name}: {len(cubes)} cubes from {rel}::{method} (tex {size[0]}x{size[1]}) -> generated/{name}.ts")


if __name__ == "__main__":
    main()
