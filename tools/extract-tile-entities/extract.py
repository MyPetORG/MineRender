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
NUM = r"(-?\d+(?:\.\d+)?)f?"

# Each target: the model file + layer-builder method (geometry), the renderer file + render method
# (seating transform), and the output module name. renderer=None skips transform extraction.
# (model_file, geom_method, renderer_file, [transform_methods], name, {skip_parts})
TARGETS = [
    ("renderer/blockentity/ChestRenderer.java", "createSingleBodyLayer", None, None, "chest", set()),
    ("model/ShulkerModel.java", "createBodyLayer", "renderer/blockentity/ShulkerBoxRenderer.java", ["render"], "shulker_box", {"head"}),
    ("renderer/blockentity/SignRenderer.java", "createSignLayer", "renderer/blockentity/SignRenderer.java", ["translateSign", "renderSign"], "sign", set()),
    ("renderer/blockentity/BannerRenderer.java", "createBodyLayer", "renderer/blockentity/BannerRenderer.java", ["render"], "banner", set()),
    # Mob skulls/heads: an 8x8x8 head box (texOffs 0,0). renderSkull's floor branch
    # (direction == null) is kept; the wall branch is skipped like other facing branches.
    ("model/SkullModel.java", "createHeadModel", "renderer/blockentity/SkullBlockRenderer.java", ["renderSkull"], "skull", set()),
]

# A poseStack op inside render(): translate / scale / a constant Y rotation. Facing-dependent
# rotations (direction.getRotation(), rotationDegrees(<non-literal>)) are skipped — we seat the
# model at its default orientation; per-block facing is applied separately via rotateY.
PS_TRANSLATE = re.compile(r"poseStack\.translate\(\s*" + r",\s*".join([NUM] * 3))
PS_SCALE = re.compile(r"poseStack\.scale\(\s*" + r",\s*".join([NUM] * 3))
PS_ROT_CONST = re.compile(r"poseStack\.mulPose\(\s*Axis\.YP\.rotationDegrees\(\s*" + NUM + r"\s*\)")
PS_ANY = re.compile(r"poseStack\.(translate|scale|mulPose)\(")


def method_body(text, method):
    # Find the DEFINITION (params `)` followed by `{`), not a call site (followed by `;`/`,`/`)`).
    for mi in re.finditer(r"\b" + re.escape(method) + r"\s*\(", text):
        k = text.index("(", mi.start())
        d, e = 0, k
        while e < len(text):
            if text[e] == "(":
                d += 1
            elif text[e] == ")":
                d -= 1
                if d == 0:
                    break
            e += 1
        if not text[e + 1 : e + 40].lstrip().startswith("{"):
            continue  # a call, not a definition
        i = text.index("{", e)
        depth, j = 0, i
        while j < len(text):
            if text[j] == "{":
                depth += 1
            elif text[j] == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        return text[i : j + 1]
    return None


# A branch is a "wall"/non-default variant we skip: a negated condition or one naming Wall.
WALL_COND = re.compile(r"!\s*\(.*(Standing|instanceof)|Wall", re.S)
# Scalar helper like `float getSignModelRenderScale() { return 1.0f; }`
RETURN_NUM = re.compile(r"return\s+" + NUM + r"\s*;")


def resolve_scale(text, expr):
    """Resolve a scale operand like `f`, `-f`, `0.75f * this.getSignModelRenderScale()` to a number,
    pulling constant returns from same-class getters."""
    expr = expr.strip()
    neg = expr.startswith("-")
    expr = expr.lstrip("-").replace("this.", "")
    mult = 1.0
    for part in expr.split("*"):
        part = part.strip().rstrip("f")
        if re.fullmatch(NUM, part + "f") or re.fullmatch(r"-?\d+(?:\.\d+)?", part):
            mult *= float(part)
        else:
            gm = re.search(r"\b" + re.escape(part.rstrip("()")) + r"\s*\([^)]*\)\s*\{[^}]*?return\s+" + NUM, text)
            mult *= float(gm.group(1)) if gm else 1.0
    return -mult if neg else mult


# poseStack ops with their raw operand text (so scale operands can be resolved).
OP = re.compile(r"poseStack\.(translate|scale|mulPose)\(\s*([^;]*?)\)\s*;", re.S)
IF = re.compile(r"\b(if|else)\b")


def ops_from_body(text, body):
    """Walk a method body, emitting transform ops while skipping wall/negated `if` branches (and the
    `else` of a taken positive `if`). Facing-dependent mulPose is dropped."""
    ops = []
    skip = []  # stack of (close_depth, is_skip)
    depth = 0
    last_if_skipped = None
    i = 0
    while i < len(body):
        # entering an if/else with a brace
        m = re.match(r"\s*(if|else)\b\s*", body[i:])
        if m:
            kw = m.group(1)
            j = i + m.end()
            cond = ""
            if kw == "if":
                # capture (cond)
                k = body.index("(", j)
                d, e = 0, k
                while e < len(body):
                    if body[e] == "(":
                        d += 1
                    elif body[e] == ")":
                        d -= 1
                        if d == 0:
                            break
                    e += 1
                cond = body[k : e + 1]
                j = body.index("{", e)
            else:
                j = body.index("{", j)
            is_skip = (bool(WALL_COND.search(cond)) if kw == "if" else (last_if_skipped is False))
            if kw == "if":
                last_if_skipped = is_skip
            depth += 1
            skip.append((depth, is_skip))
            i = j + 1
            continue
        c = body[i]
        if c == "{":
            depth += 1
        elif c == "}":
            if skip and skip[-1][0] == depth:
                skip.pop()
            depth -= 1
        elif body.startswith("poseStack.", i):
            km = re.match(r"poseStack\.(translate|scale|mulPose)\(", body[i:])
            if km:
                kind = km.group(1)
                k = i + km.end() - 1  # at the '('
                d, e = 0, k
                while e < len(body):
                    if body[e] == "(":
                        d += 1
                    elif body[e] == ")":
                        d -= 1
                        if d == 0:
                            break
                    e += 1
                args = body[k + 1 : e]
                if not any(s for _, s in skip):
                    parts = split_top_commas(args)
                    if kind == "translate":
                        a = [resolve_scale(text, x) for x in parts]
                        ops.append(["t", f(a[0] * 16), f(a[1] * 16), f(a[2] * 16)])
                    elif kind == "scale":
                        a = [resolve_scale(text, x) for x in parts]
                        ops.append(["s", f(a[0]), f(a[1]), f(a[2])])
                    else:  # mulPose: keep only a constant Axis.YP rotation, drop facing
                        rm = re.search(r"Axis\.YP\.rotationDegrees\(\s*" + NUM + r"\s*\)", args)
                        if rm:
                            ops.append(["ry", f(rm.group(1))])
                i = e + 1
                continue
        i += 1
    return ops


def split_top_commas(s):
    """Split on commas that are not nested inside parens."""
    parts, depth, cur = [], 0, ""
    for c in s:
        if c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
        if c == "," and depth == 0:
            parts.append(cur)
            cur = ""
        else:
            cur += c
    if cur.strip():
        parts.append(cur)
    return parts


def parse_transform(path, methods):
    """Parse the given transform method(s) (in order) of a renderer into our op-list, following the
    listed helper methods and skipping wall/negated branches."""
    text = open(path).read()
    ops = []
    for method in methods:
        body = method_body(text, method)
        if body:
            ops.extend(ops_from_body(text, body))
    return ops


def parse_part_offsets(path, methods):
    """Parse `this.<part>.{x,y,z} = <const>;` assignments in a renderer's render() — render-time part
    repositioning the model builder doesn't express (e.g. BannerRenderer sets `this.flag.y = -32` so
    the cloth hangs from the crossbar). Rotations (xRot/yRot/zRot) and non-constant/animated RHS
    (which don't end in `<number>;`) are ignored."""
    text = open(path).read()
    offsets = {}
    for method in methods:
        body = method_body(text, method)
        if not body:
            continue
        for m in re.finditer(r"this\.(\w+)\.([xyz])\s*=\s*" + NUM + r"\s*;", body):
            offsets.setdefault(m.group(1), [0.0, 0.0, 0.0])["xyz".index(m.group(2))] = float(
                m.group(3)
            )
    return {k: tuple(v) for k, v in offsets.items()}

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


def extract(path, method, skip_parts=(), part_offsets=None):
    part_offsets = part_offsets or {}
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
        # Skip parts the renderer doesn't draw for the block (e.g. the shulker mob's "head").
        nm = re.match(r'\s*"?(\w+)"?', stmt)
        partname = nm.group(1) if nm else ""
        if partname.lower() in skip_parts:
            continue
        # builder is everything up to the matching PartPose argument; offset is in the PartPose,
        # plus any render-time `this.<part>.{x,y,z}` repositioning from the renderer.
        off = (0.0, 0.0, 0.0)
        om = OFFSET.search(stmt)
        if om:
            off = (float(om.group(1)), float(om.group(2)), float(om.group(3)))
        po = part_offsets.get(partname.lower(), (0.0, 0.0, 0.0))
        off = (off[0] + po[0], off[1] + po[1], off[2] + po[2])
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
    outdir = os.path.join(
        os.path.dirname(__file__), "../../src/renderers/model/tileEntities/generated"
    )
    os.makedirs(outdir, exist_ok=True)
    transforms = {}
    for rel, method, rrel, rmethod, name, skip_parts in TARGETS:
        path = os.path.join(SRC, "net/minecraft/client", rel)
        if not os.path.exists(path):
            print(f"SKIP {name}: {rel} not found")
            continue
        # Renderer-derived data: the poseStack transform and any render-time `this.<part>.{x,y,z}`
        # repositioning (applied per part inside extract()).
        ops, part_offsets = [], {}
        if rrel:
            rpath = os.path.join(SRC, "net/minecraft/client", rrel)
            if os.path.exists(rpath):
                ops = parse_transform(rpath, rmethod)
                part_offsets = parse_part_offsets(rpath, rmethod)
            if ops:
                transforms[name] = ops
        cubes, size = extract(path, method, skip_parts, part_offsets)
        if not cubes:
            print(f"SKIP {name}: method {method} not parsed in {rel}")
            continue
        # A transform with a negative Y scale (scale(1,-1,-1)) is a 180° flip that inverts the side
        # faces' texture V. Bake the compensation into the side UVs (swap v0/v1) so the model reads
        # right-side-up after the flip — fixes e.g. the shulker box's interlocking lid/base teeth.
        if any(op[0] == "s" and op[2] < 0 for op in ops):
            for c in cubes:
                for face in ("left", "right", "front", "back"):
                    uv = c["uv"][face]
                    uv[1], uv[3] = uv[3], uv[1]
        with open(os.path.join(outdir, f"{name}.ts"), "w") as fh:
            fh.write(emit(name, cubes, size))
        tinfo = f", transform {len(ops)} ops" if ops else ""
        print(f"{name}: {len(cubes)} cubes (tex {size[0]}x{size[1]}){tinfo} -> generated/{name}.ts")
    # transforms map (imported by the registry)
    tl = [
        "// src/renderers/model/tileEntities/generated/transforms.ts",
        "// AUTO-GENERATED by tools/extract-tile-entities/extract.py from each block entity's",
        "// renderer render() poseStack ops (translate/scale/flip), facing rotation excluded.",
        'import type { TransformOp } from "../index";',
        "",
        "export const TRANSFORMS: Record<string, TransformOp[]> = {",
    ]
    for name, ops in transforms.items():
        tl.append(f"  {name}: {ops}," .replace("'", '"'))
    tl += ["};", ""]
    with open(os.path.join(outdir, "transforms.ts"), "w") as fh:
        fh.write("\n".join(tl))
    print("transforms ->", {k: v for k, v in transforms.items()})


if __name__ == "__main__":
    main()
