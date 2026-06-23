// src/renderers/model/tileEntities/index.ts
// Registry of block-entity (tile-entity) blocks that have no block-model geometry. Their geometry +
// transforms are reconstructed at runtime from Mojang's client.jar bytecode (TileEntityDef.source) —
// nothing is bundled. ModelRender dispatches matching blocks here.
import type { TileEntitySource } from "../../../assets/jarTileEntity";

/** One renderer-transform op (translate / scale / Y-rotation), composed in source order. */
export type TransformOp =
  | ["t", number, number, number]
  | ["s", number, number, number]
  | ["ry", number];

export interface TileEntityDef {
  /** Where this entity's geometry + transform live in Mojang's code — extracted from the jar at runtime. */
  source: TileEntitySource;
  /**
   * Full texture path under `textures/`, e.g. "entity/chest/normal". Optional: when omitted and the
   * geometry is derived (renderer-based), the renderer's single block-entity texture is used instead.
   */
  texture?: string;
  /** Optional Y rotation in degrees applied to the placed model. */
  rotateY?: number;
  /**
   * A generic transform applied when the source has no extractable transform method — currently only
   * the conduit's center-in-block (its renderer's DEFAULT_TRANSFORMATION = translate(0.5,0.5,0.5)).
   */
  transform?: TransformOp[];
  /** Keep alpha cutout (alphaTest) for entities with see-through gaps (e.g. the conduit cage). */
  cutout?: boolean;
  /** Hex color multiplied into one cube's material (a dyed part, e.g. a banner's cloth). */
  tint?: number;
  /** Index of the cube to apply `tint` to. */
  tintCube?: number;
  /**
   * Dyeable block entity: 26.2 stores colour as a data component, not a separate block, so the colour
   * is a render parameter (ModelInput.color). "tint" multiplies the dye into `tintCube` (banners);
   * "texture" appends the colour to `texture` (`entity/shulker/shulker` → `…_red`). Default "white".
   */
  dye?: "tint" | "texture";
  /** Cube indices the renderer hides for this variant (e.g. a wall banner's pole). */
  skipCubes?: number[];
  /** Render both faces (flat zero-depth parts like the decorated pot's walls). */
  doubleSide?: boolean;
}

// Minecraft dye colors (DyeColor textureDiffuseColor), used to tint banners/beds/etc.
const DYE_COLORS: Record<string, number> = {
  white: 0xf9fffe,
  orange: 0xf9801d,
  magenta: 0xc74ebd,
  light_blue: 0x3ab3da,
  yellow: 0xfed83d,
  lime: 0x80c71f,
  pink: 0xf38baa,
  gray: 0x474f52,
  light_gray: 0x9d9d97,
  cyan: 0x169c9c,
  purple: 0x8932b8,
  blue: 0x3c44aa,
  brown: 0x835432,
  green: 0x5e7c16,
  red: 0xb02e26,
  black: 0x1d1d21,
};

/** The dye tint (DyeColor.textureDiffuseColor) for a colour name; white when unknown. */
export function dyeTint(color: string): number {
  return DYE_COLORS[color] ?? DYE_COLORS.white!;
}

// Runtime-extraction sources for the entities whose geometry the bytecode walker reproduces exactly
// (verified byte-for-byte against the bundled models). Geometry + transform are pulled from Mojang's
// jar at render time; the bundled model stays only as an offline fallback.
const CHEST_SOURCE: TileEntitySource = {
  geom: { renderer: "ChestRenderer", layer: "createSingleBodyLayer" },
};
const SKULL_SOURCE: TileEntitySource = {
  geom: { cls: "model/object/skull/SkullModel", method: "createHeadModel" },
  transform: {
    cls: "renderer/blockentity/SkullBlockRenderer",
    method: "createGroundTransformation",
  },
};
// Shulker box: the box-specific layer (base + lid, no mob head) — derived from the box renderer, which
// the derivation resolves to ShulkerModel.createBoxLayer (cleaner than the mob createBodyLayer + a
// manual head-skip). Transform from the box renderer.
const SHULKER_SOURCE: TileEntitySource = {
  geom: { renderer: "ShulkerBoxRenderer", layer: "createBoxLayer" },
  transform: { cls: "renderer/blockentity/ShulkerBoxRenderer", method: "createModelTransform" },
};

const TILE_ENTITIES: Record<string, TileEntityDef> = {
  // Chests share one geometry; only the texture differs.
  chest: { source: CHEST_SOURCE, texture: "entity/chest/normal" },
  trapped_chest: { source: CHEST_SOURCE, texture: "entity/chest/trapped" },
  ender_chest: { source: CHEST_SOURCE, texture: "entity/chest/ender" },
  // Conduit: the inactive shell from the renderer, centred in the block (DEFAULT_TRANSFORMATION). The
  // texture stays explicit — ConduitRenderer references several sprites (shell/eye/wind/cage), so it has
  // no single auto-derivable texture.
  conduit: {
    source: { geom: { renderer: "ConduitRenderer", layer: "createShellLayer" } },
    texture: "entity/conduit/base",
    transform: [["t", 8, 8, 8]],
    cutout: true,
  },
  decorated_pot: {
    source: {
      geom: { renderer: "DecoratedPotRenderer", layer: "createBaseLayer" },
      layers: [{ renderer: "DecoratedPotRenderer", layer: "createSidesLayer" }],
    },
    texture: "entity/decorated_pot/decorated_pot_base",
    doubleSide: true,
  },
  // 26.2 has two shulker blocks: the plain shulker_box, and one dyed_shulker_box whose colour is a
  // data component (a render parameter here) → entity/shulker/shulker_<colour>.
  shulker_box: { source: SHULKER_SOURCE, texture: "entity/shulker/shulker", cutout: true },
  dyed_shulker_box: { source: SHULKER_SOURCE, texture: "entity/shulker/shulker", dye: "texture", cutout: true },
  // Auto-derived from the jar: a single block-entity texture (via SpriteMapper.defaultNamespaceApply) +
  // derived geometry, texture OMITTED (taken from the renderer), centred in the block. The enchanting
  // table is its floating book; it reads well centred. (The bell also derives cleanly but its scale is
  // inline in submit() — not a derivable transform method — so it renders oversized; left out.)
  enchanting_table: {
    source: { geom: { renderer: "EnchantTableRenderer", layer: "createBodyLayer" } },
    transform: [["t", 8, 8, 8]],
  },
};

// Banners: 26.2 has a single `banner` block (+ `wall_banner`); the dye colour is a data component, so
// it's a render parameter (ModelInput.color) that tints the cloth (cube 0). The pole and crossbar
// (cubes 1-2) stay neutral. Runtime geometry = the flag layer (cube 0) merged with the body layer
// (pole+bar); both take a standing=true boolean, and the transform comes from the renderer's
// Transformation (built from static MODEL_TRANSLATION/MODEL_SCALE vectors).
const BANNER_SOURCE: TileEntitySource = {
  geom: { renderer: "BannerRenderer", layer: "createFlagLayer", args: [1] },
  layers: [{ renderer: "BannerRenderer", layer: "createBodyLayer", args: [1] }],
  transform: { cls: "renderer/blockentity/BannerRenderer", method: "modelTransformation" },
};
TILE_ENTITIES.banner = { source: BANNER_SOURCE, texture: "entity/banner/base", dye: "tint", tintCube: 0 };

// Wall banner: the same flag + crossbar mounted lower against the wall with no pole — the
// standing=false branch of both layer methods produces exactly that geometry (so no pole cube to hide).
const BANNER_WALL_SOURCE: TileEntitySource = {
  geom: { renderer: "BannerRenderer", layer: "createFlagLayer", args: [0] },
  layers: [{ renderer: "BannerRenderer", layer: "createBodyLayer", args: [0] }],
  transform: { cls: "renderer/blockentity/BannerRenderer", method: "modelTransformation" },
};
TILE_ENTITIES.wall_banner = {
  source: BANNER_WALL_SOURCE,
  texture: "entity/banner/base",
  dye: "tint",
  tintCube: 0,
};

// Mob skulls/heads: one 8x8x8 head box, the mob's entity texture sampled at the head UV. Wall
// variants share the same head (only the in-world mount position differs, which a single-block
// preview doesn't show). Dragon/piglin use bespoke models and are not covered here.
const SKULL_TEXTURES: Record<string, string> = {
  skeleton_skull: "entity/skeleton/skeleton",
  wither_skeleton_skull: "entity/skeleton/wither_skeleton",
  zombie_head: "entity/zombie/zombie",
  creeper_head: "entity/creeper/creeper",
  player_head: "entity/player/wide/steve",
};
for (const [name, texture] of Object.entries(SKULL_TEXTURES)) {
  const def: TileEntityDef = { source: SKULL_SOURCE, texture };
  TILE_ENTITIES[name] = def;
  TILE_ENTITIES[name.replace("_skull", "_wall_skull").replace("_head", "_wall_head")] = def;
}

// Copper chests: the single-chest geometry with a per-oxidation texture (entity/chest/copper*).
// Waxing changes nothing visually, so each waxed_* variant reuses its unwaxed texture.
const COPPER_CHEST_TEXTURES: Record<string, string> = {
  copper_chest: "copper",
  exposed_copper_chest: "copper_exposed",
  weathered_copper_chest: "copper_weathered",
  oxidized_copper_chest: "copper_oxidized",
};
for (const [name, tex] of Object.entries(COPPER_CHEST_TEXTURES)) {
  const def: TileEntityDef = { source: CHEST_SOURCE, texture: `entity/chest/${tex}` };
  TILE_ENTITIES[name] = def;
  TILE_ENTITIES[`waxed_${name}`] = def;
}

// (Coloured shulker boxes are the single dyed_shulker_box block above, with the colour as a parameter.)

// Copper golem statues reuse the live mob's CopperGolemModel.createBodyLayer; the transform is the
// statue renderer's Matrix4f translate + the statue model's setupAnim flip (root.zRot = PI).
const COPPER_GOLEM_TEXTURES: Record<string, string> = {
  copper_golem_statue: "copper_golem",
  exposed_copper_golem_statue: "copper_golem_exposed",
  weathered_copper_golem_statue: "copper_golem_weathered",
  oxidized_copper_golem_statue: "copper_golem_oxidized",
};
// Runtime source: geometry from the mob model + transform from the statue renderer's Matrix4f and the
// statue model's setupAnim flip. Verified to reproduce the bundled geometry + transform exactly.
const COPPER_GOLEM_SOURCE: TileEntitySource = {
  geom: { renderer: "CopperGolemStatueBlockRenderer", layer: "createBodyLayer" },
  transform: {
    cls: "renderer/blockentity/CopperGolemStatueBlockRenderer",
    method: "createModelTransformation",
  },
  setupAnim: { cls: "model/object/statue/CopperGolemStatueModel" },
};
for (const [name, tex] of Object.entries(COPPER_GOLEM_TEXTURES)) {
  const def: TileEntityDef = {
    source: COPPER_GOLEM_SOURCE,
    texture: `entity/copper_golem/${tex}`,
    cutout: true, // the mob model uses entityCutout
  };
  TILE_ENTITIES[name] = def;
  TILE_ENTITIES[`waxed_${name}`] = def;
}
// Dragon head: real geometry from extract_new_era.py (DragonHeadModel.createHeadLayer, named/inline-UV
// addBox + a baked .scaled(0.75) head). A skull-type block, so it reuses the skull transform.
const dragonHead: TileEntityDef = {
  source: {
    // The dragon head is the one skull-type the SkullBlockRenderer bakes via a direct ModelLayer, so
    // the derivation finds it (the other skull models come from a type-map it can't follow).
    geom: { renderer: "SkullBlockRenderer", layer: "createHeadLayer" },
    transform: SKULL_SOURCE.transform, // a skull-type block: same ground transform as skulls
  },
  texture: "entity/enderdragon/dragon",
  cutout: true,
};
TILE_ENTITIES.dragon_head = dragonHead;
TILE_ENTITIES.dragon_wall_head = dragonHead;

// Piglin head: full geometry from extract_new_era.py — head + the two ears, each a rotated group
// (PartPose zRot ±π/6, now handled). A skull-type block, so it reuses the skull transform.
const piglinHead: TileEntityDef = {
  source: {
    // The piglin head layer delegates to AbstractPiglinModel.addHead(deformation, mesh); name that
    // helper directly (its params don't affect the stored geometry). A skull-type ground transform.
    geom: { cls: "model/monster/piglin/AbstractPiglinModel", method: "addHead" },
    transform: SKULL_SOURCE.transform,
  },
  texture: "entity/piglin/piglin",
};
TILE_ENTITIES.piglin_head = piglinHead;
TILE_ENTITIES.piglin_wall_head = piglinHead;

// The end portal / end gateway are a shader-driven void, not geometry — we don't render them (a
// bundled placeholder cube would be both bundled geometry and a misrepresentation).

/** Look up a tile-entity definition by block name (with or without a "minecraft:" namespace). */
export function getTileEntity(name: string): TileEntityDef | undefined {
  const colon = name.indexOf(":");
  const bare = colon === -1 ? name : name.slice(colon + 1);
  return TILE_ENTITIES[bare];
}

/** Every registered tile-entity block name (chests, banners, skulls, shulkers, …), sorted. */
export function tileEntityNames(): string[] {
  return Object.keys(TILE_ENTITIES).sort();
}
