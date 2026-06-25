// src/renderers/model/tileEntities/index.ts
// Registry of block-entity (tile-entity) blocks that have no block-model geometry. The block LIST is
// DERIVED from the jar (deriveBlockEntities → block → renderer); each block's geometry + transform are
// reconstructed at runtime from Mojang's bytecode (TileEntitySource), and a small per-RENDERER config
// supplies the texture/flags the jar can't hand us (the "texture wall"). Nothing geometry is bundled.
import { jarSourceFor, type TileEntitySource } from "../../../assets/jarTileEntity";
import { deriveBlockEntities, type DerivedBlockEntities } from "../../../assets/deriveBlockEntities";
import { MC_VERSION } from "../../../assets/source";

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
  /** A generic transform applied when the source has no extractable transform method (conduit centering). */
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

// Minecraft dye colors (DyeColor textureDiffuseColor), used to tint banners.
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

// ---- runtime-extraction sources (geometry method + transform method; geometry VALUES from bytecode) --
const CHEST_SOURCE: TileEntitySource = {
  geom: { renderer: "ChestRenderer", layer: "createSingleBodyLayer" },
};
const SKULL_SOURCE: TileEntitySource = {
  geom: { cls: "model/object/skull/SkullModel", method: "createHeadModel" },
  transform: { cls: "renderer/blockentity/SkullBlockRenderer", method: "createGroundTransformation" },
};
const SHULKER_SOURCE: TileEntitySource = {
  geom: { renderer: "ShulkerBoxRenderer", layer: "createBoxLayer" },
  transform: { cls: "renderer/blockentity/ShulkerBoxRenderer", method: "createModelTransform" },
};
const BANNER_SOURCE: TileEntitySource = {
  geom: { renderer: "BannerRenderer", layer: "createFlagLayer", args: [1] },
  layers: [{ renderer: "BannerRenderer", layer: "createBodyLayer", args: [1] }],
  transform: { cls: "renderer/blockentity/BannerRenderer", method: "modelTransformation" },
};
const BANNER_WALL_SOURCE: TileEntitySource = {
  geom: { renderer: "BannerRenderer", layer: "createFlagLayer", args: [0] },
  layers: [{ renderer: "BannerRenderer", layer: "createBodyLayer", args: [0] }],
  transform: { cls: "renderer/blockentity/BannerRenderer", method: "modelTransformation" },
};
const COPPER_GOLEM_SOURCE: TileEntitySource = {
  geom: { renderer: "CopperGolemStatueBlockRenderer", layer: "createBodyLayer" },
  transform: {
    cls: "renderer/blockentity/CopperGolemStatueBlockRenderer",
    method: "createModelTransformation",
  },
  setupAnim: { cls: "model/object/statue/CopperGolemStatueModel" },
};
const DECORATED_POT_SOURCE: TileEntitySource = {
  geom: { renderer: "DecoratedPotRenderer", layer: "createBaseLayer" },
  layers: [{ renderer: "DecoratedPotRenderer", layer: "createSidesLayer" }],
};
const CONDUIT_SOURCE: TileEntitySource = {
  geom: { renderer: "ConduitRenderer", layer: "createShellLayer" },
};
const ENCHANT_SOURCE: TileEntitySource = {
  geom: { renderer: "EnchantTableRenderer", layer: "createBodyLayer" },
};
// Dragon head: the one skull-type SkullBlockRenderer bakes via a direct ModelLayer (so it derives);
// the other skull models come from a type-map the derivation can't follow.
const DRAGON_HEAD_SOURCE: TileEntitySource = {
  geom: { renderer: "SkullBlockRenderer", layer: "createHeadLayer" },
  transform: SKULL_SOURCE.transform,
};
// Piglin head: layer delegates to AbstractPiglinModel.addHead (a cross-class helper named directly).
const PIGLIN_HEAD_SOURCE: TileEntitySource = {
  geom: { cls: "model/monster/piglin/AbstractPiglinModel", method: "addHead" },
  transform: SKULL_SOURCE.transform,
};

// ---- per-block texture rules (the "texture wall": convention where possible, specials by name) -------
function chestTexture(block: string): string {
  if (block === "chest") return "entity/chest/normal";
  if (block === "trapped_chest") return "entity/chest/trapped";
  if (block === "ender_chest") return "entity/chest/ender";
  // copper chests: optional waxed_ + optional {oxidation}_ + copper_chest → entity/chest/copper[_ox].
  const ox = block.replace(/^waxed_/, "").match(/^(exposed|weathered|oxidized)_copper_chest$/);
  return ox ? `entity/chest/copper_${ox[1]}` : "entity/chest/copper";
}
function copperGolemTexture(block: string): string {
  const ox = block.replace(/^waxed_/, "").match(/^(exposed|weathered|oxidized)_copper_golem_statue$/);
  return ox ? `entity/copper_golem/copper_golem_${ox[1]}` : "entity/copper_golem/copper_golem";
}
// Mob skull/head → its entity texture. Most follow the mob name; a few are special.
const SKULL_MOB_TEXTURE: Record<string, string> = {
  skeleton: "entity/skeleton/skeleton",
  wither_skeleton: "entity/skeleton/wither_skeleton",
  zombie: "entity/zombie/zombie",
  creeper: "entity/creeper/creeper",
  player: "entity/player/wide/steve",
};
function skullDef(block: string): TileEntityDef {
  if (block.startsWith("dragon_"))
    return { source: DRAGON_HEAD_SOURCE, texture: "entity/enderdragon/dragon", cutout: true };
  if (block.startsWith("piglin_"))
    return { source: PIGLIN_HEAD_SOURCE, texture: "entity/piglin/piglin" };
  const mob = block.replace("_wall", "").replace(/_skull$|_head$/, "");
  return { source: SKULL_SOURCE, texture: SKULL_MOB_TEXTURE[mob] ?? `entity/${mob}/${mob}` };
}

// ---- per-RENDERER config: renderer simple-name → how to build a def for one of its blocks ------------
// A renderer absent here is intentionally not rendered (signs/shelves are block-models; beacon/campfire/
// vault/etc. are shaders/animations/state-driven with no auto-derivable texture; bell needs an inline
// submit() transform). So the rendered block set = jar blocks whose renderer appears below.
const RENDERER_CONFIG: Record<string, (block: string) => TileEntityDef> = {
  ChestRenderer: (b) => ({ source: CHEST_SOURCE, texture: chestTexture(b) }),
  ShulkerBoxRenderer: (b) =>
    b === "dyed_shulker_box"
      ? { source: SHULKER_SOURCE, texture: "entity/shulker/shulker", dye: "texture", cutout: true }
      : { source: SHULKER_SOURCE, texture: "entity/shulker/shulker", cutout: true },
  BannerRenderer: (b) => ({
    source: b.startsWith("wall_") ? BANNER_WALL_SOURCE : BANNER_SOURCE,
    texture: "entity/banner/base",
    dye: "tint",
    tintCube: 0,
  }),
  SkullBlockRenderer: skullDef,
  CopperGolemStatueBlockRenderer: (b) => ({
    source: COPPER_GOLEM_SOURCE,
    texture: copperGolemTexture(b),
    cutout: true,
  }),
  DecoratedPotRenderer: () => ({
    source: DECORATED_POT_SOURCE,
    texture: "entity/decorated_pot/decorated_pot_base",
    doubleSide: true,
  }),
  ConduitRenderer: () => ({
    source: CONDUIT_SOURCE,
    texture: "entity/conduit/base", // multi-sprite renderer → no single auto-derivable texture
    transform: [["t", 8, 8, 8]],
    cutout: true,
  }),
  // Geometry + texture both derived from the jar (texture omitted → taken from the renderer).
  EnchantTableRenderer: () => ({ source: ENCHANT_SOURCE, transform: [["t", 8, 8, 8]] }),
};

/**
 * Build the tile-entity registry from the jar-derived block→renderer map: every block whose renderer
 * has config above becomes a def. Pure + synchronous (the jar work is done by deriveBlockEntities).
 */
export function tileEntitiesFrom(derived: DerivedBlockEntities): Map<string, TileEntityDef> {
  const map = new Map<string, TileEntityDef>();
  const add = (block: string, renderer: string | undefined) => {
    const cfg = renderer ? RENDERER_CONFIG[renderer] : undefined;
    if (cfg) map.set(block, cfg(block));
  };
  for (const [block, renderer] of derived.blockToRenderer) add(block, renderer);
  // The derivation doesn't expand WeatheringCopperCollection, so add the copper chest/golem oxidation +
  // waxed variants (the fixed Minecraft oxidation levels) under the same renderer.
  for (const base of ["copper_chest", "copper_golem_statue"]) {
    const renderer = derived.blockToRenderer.get(base);
    for (const ox of ["", "exposed_", "weathered_", "oxidized_"]) {
      add(`${ox}${base}`, renderer);
      add(`waxed_${ox}${base}`, renderer);
    }
  }
  return map;
}

// The live registry, built once from the jar. Empty until ensureTileEntities runs.
let registry = new Map<string, TileEntityDef>();
let built = false;

/** Build the registry from the jar-derived data (idempotent — only the first call does work). */
export function ensureTileEntities(derived: DerivedBlockEntities): void {
  if (built) return;
  registry = tileEntitiesFrom(derived);
  built = true;
}

/** Look up a tile-entity definition by block name (with or without a "minecraft:" namespace). */
export function getTileEntity(name: string): TileEntityDef | undefined {
  const colon = name.indexOf(":");
  return registry.get(colon === -1 ? name : name.slice(colon + 1));
}

/** Every registered tile-entity block name (empty until {@link ensureTileEntities} has run), sorted. */
export function tileEntityNames(): string[] {
  return [...registry.keys()].sort();
}

/**
 * Fetch the jar's block-entity registry and build the tile-entity list (idempotent). Call this before
 * using {@link tileEntityNames}/{@link getTileEntity} outside of a render (e.g. to populate a UI list);
 * ModelRender does it automatically before dispatch. Returns the derived names.
 */
export async function loadTileEntities(): Promise<string[]> {
  ensureTileEntities(await deriveBlockEntities(await jarSourceFor(MC_VERSION)));
  return tileEntityNames();
}
