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
