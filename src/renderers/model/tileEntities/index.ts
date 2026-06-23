// src/renderers/model/tileEntities/index.ts
// Registry of block-entity (tile-entity) blocks that have no block-model geometry and are instead
// drawn from a bundled entity model. ModelRender dispatches matching blocks here.
import type { EntityModelJson } from "../../../formats/entity";
import type { TileEntitySource } from "../../../assets/jarTileEntity";
import { chestModel } from "./generated/chest";
import { shulker_boxModel } from "./generated/shulker_box";
import { bannerModel } from "./generated/banner";
import { skullModel } from "./generated/skull";
import { decorated_potModel } from "./generated/decorated_pot";
import { copper_golem_statueModel } from "./generated/copper_golem_statue";
import { dragon_headModel } from "./generated/dragon_head";
import { piglin_headModel } from "./generated/piglin_head";
import { TRANSFORMS } from "./generated/transforms";
import { conduitModel } from "./conduit";
import { cubeModel } from "./cube";

/** One renderer-transform op (translate / scale / Y-rotation), composed in source order. */
export type TransformOp =
  | ["t", number, number, number]
  | ["s", number, number, number]
  | ["ry", number];

export interface TileEntityDef {
  /**
   * Where this entity's geometry + transform live in Mojang's code (class/method references — facts,
   * not designs). When set, geometry is extracted from the jar at runtime; `model`/`transform` (if
   * present) are only a fallback for when the jar is unreachable.
   */
  source?: TileEntitySource;
  /** Bundled entity-model geometry (box/UV format, 16 units = 1 block). Fallback when `source` is set. */
  model?: EntityModelJson;
  /** Full texture path under `textures/`, e.g. "entity/chest/normal" or "block/oak_sign". */
  texture: string;
  /** Optional Y rotation in degrees applied to the placed model. */
  rotateY?: number;
  /**
   * Renderer transform (translate/scale/flip from the block entity's render()), composed in source
   * order, that seats a model authored in centered model space into the 16-unit block cell.
   */
  transform?: TransformOp[];
  /** Keep alpha cutout (alphaTest) for entities with see-through gaps (e.g. the conduit cage). */
  cutout?: boolean;
  /** Hex color multiplied into one cube's material (a dyed part, e.g. a banner's cloth). */
  tint?: number;
  /** Index of the cube to apply `tint` to. */
  tintCube?: number;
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

// Runtime-extraction sources for the entities whose geometry the bytecode walker reproduces exactly
// (verified byte-for-byte against the bundled models). Geometry + transform are pulled from Mojang's
// jar at render time; the bundled model stays only as an offline fallback.
const CHEST_SOURCE: TileEntitySource = {
  geom: { cls: "model/object/chest/ChestModel", method: "createSingleBodyLayer" },
};
const SKULL_SOURCE: TileEntitySource = {
  geom: { cls: "model/object/skull/SkullModel", method: "createHeadModel" },
  transform: {
    cls: "renderer/blockentity/SkullBlockRenderer",
    method: "createGroundTransformation",
  },
};
// Shulker box: geometry from the mob model's createBodyLayer (base+lid built by its createShellMesh
// helper), dropping the mob "head"; transform from the box renderer. Matches the bundled geometry.
const SHULKER_SOURCE: TileEntitySource = {
  geom: { cls: "model/monster/shulker/ShulkerModel", method: "createBodyLayer" },
  transform: { cls: "renderer/blockentity/ShulkerBoxRenderer", method: "createModelTransform" },
  skipParts: ["head"],
};

const TILE_ENTITIES: Record<string, TileEntityDef> = {
  // Chests share one geometry; only the texture differs.
  chest: { source: CHEST_SOURCE, model: chestModel, texture: "entity/chest/normal" },
  trapped_chest: { source: CHEST_SOURCE, model: chestModel, texture: "entity/chest/trapped" },
  ender_chest: { source: CHEST_SOURCE, model: chestModel, texture: "entity/chest/ender" },
  conduit: { model: conduitModel, texture: "entity/conduit/base", cutout: true },
  decorated_pot: {
    source: {
      geom: { cls: "renderer/blockentity/DecoratedPotRenderer", method: "createBaseLayer" },
      layers: [{ cls: "renderer/blockentity/DecoratedPotRenderer", method: "createSidesLayer" }],
    },
    model: decorated_potModel,
    texture: "entity/decorated_pot/decorated_pot_base",
    doubleSide: true,
  },
  shulker_box: {
    source: SHULKER_SOURCE,
    model: shulker_boxModel,
    texture: "entity/shulker/shulker",
    transform: TRANSFORMS.shulker_box,
    cutout: true,
  },
};

// Banners: one geometry + the white base texture; the cloth (cube 0) is dyed per colour. The pole
// and crossbar (cubes 1-2) stay neutral. Runtime geometry = the flag layer (cube 0) merged with the
// body layer (pole+bar); both take a standing=true boolean, and the transform comes from the
// renderer's Transformation (built from static MODEL_TRANSLATION/MODEL_SCALE vectors).
const BANNER_SOURCE: TileEntitySource = {
  geom: { cls: "model/object/banner/BannerFlagModel", method: "createFlagLayer", args: [1] },
  layers: [{ cls: "model/object/banner/BannerModel", method: "createBodyLayer", args: [1] }],
  transform: { cls: "renderer/blockentity/BannerRenderer", method: "modelTransformation" },
};
for (const [color, hex] of Object.entries(DYE_COLORS)) {
  TILE_ENTITIES[`${color}_banner`] = {
    source: BANNER_SOURCE,
    model: bannerModel,
    texture: "entity/banner/base",
    transform: TRANSFORMS.banner,
    tint: hex,
    tintCube: 0,
  };
}

// Wall banners: same cloth/crossbar as the standing banner (and the same per-colour tint), but the
// pole is hidden (this.pole.visible = false) and the banner is mounted lower and pushed back against
// the wall. Hand-authored from BannerRenderer's wall branch (facing rotation excluded):
//   translate(0.5,-0.1667,0.5) · translate(0,-0.3125,-0.4375) · scale(0.6667,-0.6667,-0.6667)
// (translations are in block units, ×16 to texels; the two combine to t(8,-7.67,1)).
const BANNER_WALL_TRANSFORM: TransformOp[] = [
  ["t", 8, -7.6667, 1],
  ["s", 0.6666667, -0.6666667, -0.6666667],
];
for (const [color, hex] of Object.entries(DYE_COLORS)) {
  TILE_ENTITIES[`${color}_wall_banner`] = {
    model: bannerModel,
    texture: "entity/banner/base",
    transform: BANNER_WALL_TRANSFORM,
    tint: hex,
    tintCube: 0,
    skipCubes: [1], // pole (cube 1) hidden on wall banners
  };
}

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
  const def: TileEntityDef = {
    source: SKULL_SOURCE,
    model: skullModel,
    texture,
    transform: TRANSFORMS.skull,
  };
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
  const def: TileEntityDef = {
    source: CHEST_SOURCE,
    model: chestModel,
    texture: `entity/chest/${tex}`,
  };
  TILE_ENTITIES[name] = def;
  TILE_ENTITIES[`waxed_${name}`] = def;
}

// Coloured shulker boxes: same geometry/transform as the default, but a dedicated texture per
// colour (shulker_<color>.png) rather than a tint.
for (const color of Object.keys(DYE_COLORS)) {
  TILE_ENTITIES[`${color}_shulker_box`] = {
    source: SHULKER_SOURCE,
    model: shulker_boxModel,
    texture: `entity/shulker/shulker_${color}`,
    transform: TRANSFORMS.shulker_box,
    cutout: true,
  };
}

// Copper golem statues: real geometry, extracted from 26.2 by tools/extract-tile-entities/
// extract_new_era.py (the statue reuses the live mob's CopperGolemModel.createBodyLayer). Transform
// from the renderer's Matrix4f translate + the statue model's setupAnim flip (root.zRot = PI).
const COPPER_GOLEM_STATUE_TRANSFORM: TransformOp[] = [
  ["t", 8, 0, 8],
  ["s", -1, -1, 1],
];
const COPPER_GOLEM_TEXTURES: Record<string, string> = {
  copper_golem_statue: "copper_golem",
  exposed_copper_golem_statue: "copper_golem_exposed",
  weathered_copper_golem_statue: "copper_golem_weathered",
  oxidized_copper_golem_statue: "copper_golem_oxidized",
};
// Runtime source: geometry from the mob model + transform from the statue renderer's Matrix4f and the
// statue model's setupAnim flip. Verified to reproduce the bundled geometry + transform exactly.
const COPPER_GOLEM_SOURCE: TileEntitySource = {
  geom: { cls: "model/animal/golem/CopperGolemModel", method: "createBodyLayer" },
  transform: {
    cls: "renderer/blockentity/CopperGolemStatueBlockRenderer",
    method: "createModelTransformation",
  },
  setupAnim: { cls: "model/object/statue/CopperGolemStatueModel" },
};
for (const [name, tex] of Object.entries(COPPER_GOLEM_TEXTURES)) {
  const def: TileEntityDef = {
    source: COPPER_GOLEM_SOURCE,
    model: copper_golem_statueModel,
    texture: `entity/copper_golem/${tex}`,
    transform: COPPER_GOLEM_STATUE_TRANSFORM,
    cutout: true, // the mob model uses entityCutout
  };
  TILE_ENTITIES[name] = def;
  TILE_ENTITIES[`waxed_${name}`] = def;
}
// Dragon head: real geometry from extract_new_era.py (DragonHeadModel.createHeadLayer, named/inline-UV
// addBox + a baked .scaled(0.75) head). A skull-type block, so it reuses the skull transform.
const dragonHead: TileEntityDef = {
  source: {
    geom: { cls: "model/object/skull/DragonHeadModel", method: "createHeadLayer" },
    transform: SKULL_SOURCE.transform, // a skull-type block: same ground transform as skulls
  },
  model: dragon_headModel,
  texture: "entity/enderdragon/dragon",
  transform: TRANSFORMS.skull,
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
  model: piglin_headModel,
  texture: "entity/piglin/piglin",
  transform: TRANSFORMS.skull,
};
TILE_ENTITIES.piglin_head = piglinHead;
TILE_ENTITIES.piglin_wall_head = piglinHead;

// Placeholders (see ./cube): the end portal/gateway read as a dark void (a shader effect, not
// geometry).
TILE_ENTITIES.end_portal = { model: cubeModel, texture: "block/black_concrete" };
TILE_ENTITIES.end_gateway = { model: cubeModel, texture: "block/black_concrete" };

/** Look up a tile-entity definition by block name (with or without a "minecraft:" namespace). */
export function getTileEntity(name: string): TileEntityDef | undefined {
  const colon = name.indexOf(":");
  const bare = colon === -1 ? name : name.slice(colon + 1);
  return TILE_ENTITIES[bare];
}
