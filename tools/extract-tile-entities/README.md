# Tile-entity geometry extractor

Block entities (chest, sign, banner, bell, conduit, decorated pot, bed, shulker box, skulls) have
**no geometry in the Minecraft asset jar** — their shapes exist only as
`CubeListBuilder.texOffs(...).addBox(...)` calls in Minecraft's Java client. This tool parses those
builders from a mapped decompile and emits MineRender's bundled entity-model format into
`src/renderers/model/tileEntities/generated/`, so the geometry comes from Mojang's code (versionable,
re-runnable) instead of being hand-transcribed.

## Regenerate

1. Produce a mapped decompile of the client (official Mojang mappings). The quickest is
   [DecompilerMC](https://github.com/hube12/DecompilerMC):

   ```bash
   git clone https://github.com/hube12/DecompilerMC /tmp/DecompilerMC
   cd /tmp/DecompilerMC && python3 main.py --mcversion 1.20.1 --side client --clean --quiet
   # output: /tmp/DecompilerMC/src/1.20.1/client
   ```

2. Run the extractor against it:

   ```bash
   python3 tools/extract-tile-entities/extract.py /tmp/DecompilerMC/src/1.20.1/client
   npx prettier --write src/renderers/model/tileEntities/generated/*.ts
   ```

## How it maps Java → our format

- `origin = addBox(x,y,z) + accumulated PartPose.offset(...)` (Y-up, no flip)
- `size   = addBox(w,h,d)`
- per-face UVs follow Minecraft's `ModelPart.Cube` unwrap (`DOWN=[u+d,v,u+d+w,v+d]`,
  `UP=[u+d+w,v+d,u+d+2w,v]`, sides on the lower row), mapped to MineRender's face order
  (`left=+x, right=-x, top=+y, bottom=-y, front=+z, back=-z`).

Validated against the hand-authored chest: identical origins/sizes, axis-correct UVs, renders
correctly.

## Per-renderer transforms (the part NOT in the model)

The extractor emits **model geometry only**. Some block entities are positioned/scaled/flipped by
their renderer (signs are scaled ~2/3 and raised, banners hang, beds/double-chests are placed per
half). Those transforms live in the registry (`tileEntities/index.ts`), not here.

## Two eras: `extract.py` (≤1.21.x) vs `extract_new_era.py` (26.x+)

`extract.py` assumes the ≤1.21.x shape: geometry inline in the block-entity renderer, transform inline
as `poseStack.translate/scale` in `render()`. **26.x reorganised the client**, so a separate tool —
`extract_new_era.py` — handles it. The geometry is _still_ `CubeListBuilder.addBox` (NOT data-driven),
so the box-UV unwrap and number parsing are shared; only the surrounding structure changed:

- **Indirection** — geometry is registered by layer name in `LayerDefinitions.createRoots()`
  (`result.put(ModelLayers.X, SomeModel.createXxx())`); block-entity statues reuse the live **mob**
  model. The tool resolves a `ModelLayers` name → `(class, method)`.
- **Nesting** — parts form a tree (`root→body→head/ears`); each part's `PartPose.offset` and uniform
  `.scaled()` compose down the tree and bake into axis-aligned boxes. A part with a `PartPose`
  **rotation** instead becomes its own group (pivot + rotation) — valid while its ancestors aren't
  themselves rotated (else the transforms can't fold into one group; the tool warns).
- **Helpers** — a create method may just delegate to a static mesh-filler (`PiglinModel.addHead(mesh)`);
  the tool follows it to wherever it's defined (often a parent class).
- **addBox forms** — named (`addBox("name", x,y,z,w,h,d)`), inline-UV (`addBox("name", …,u,v)`), and the
  unnamed `texOffs(u,v).addBox(...)`; `.mirror(true/false)` toggles per-box UV mirror.
- **Transform** — moved to the renderer's `new Matrix4f().translation(...)` + the model's `setupAnim`
  (`root.zRot = PI` == the entity flip); skull-type heads reuse the skull transform.

```bash
# 26.x ships the client jar DEOBFUSCATED (no client_mappings — there's nothing to remap), so decompile
# the jar directly instead of via DecompilerMC:
#   url from https://launchermeta.mojang.com/mc/game/version_manifest_v2.json -> <ver> -> downloads.client
#   java -jar fernflower.jar <extracted classes> <out>   (note: fernflower emits 0.5F, handled by NUM=[fF])
python3 tools/extract-tile-entities/extract_new_era.py /tmp/mc262/src
```

Covered: copper golem statue (8 variants), ender dragon head, piglin head (rotated ears). **Not yet**
(TODO): a rotated part under a _rotated_ parent (would need genuinely nested groups in the entity
model, not a single pivot+rotation — no current block entity hits this; the tool warns if one does).
End portal/gateway stay placeholders (a shader effect, not geometry).
