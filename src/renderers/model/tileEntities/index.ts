// src/renderers/model/tileEntities/index.ts
// Registry of block-entity (tile-entity) blocks that have no block-model geometry and are instead
// drawn from a bundled entity model. ModelRender dispatches matching blocks here.
import type { EntityModelJson } from "../../../formats/entity";
import { chestModel } from "./generated/chest";
import { shulker_boxModel } from "./generated/shulker_box";
import { signModel } from "./generated/sign";
import { bannerModel } from "./generated/banner";
import { TRANSFORMS } from "./generated/transforms";
import { conduitModel } from "./conduit";

/** One renderer-transform op (translate / scale / Y-rotation), composed in source order. */
export type TransformOp =
  | ["t", number, number, number]
  | ["s", number, number, number]
  | ["ry", number];

export interface TileEntityDef {
  /** Bundled entity-model geometry (box/UV format, 16 units = 1 block). */
  model: EntityModelJson;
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
}

// Sign wood types: one geometry + transform, per-wood texture (block/<wood>_sign.png as of 26.2;
// signs moved out of entity/signs/).
const SIGN_WOODS = [
  "oak",
  "spruce",
  "birch",
  "jungle",
  "acacia",
  "dark_oak",
  "mangrove",
  "cherry",
  "bamboo",
  "crimson",
  "warped",
];

const TILE_ENTITIES: Record<string, TileEntityDef> = {
  // Chests share one geometry; only the texture differs.
  chest: { model: chestModel, texture: "entity/chest/normal" },
  trapped_chest: { model: chestModel, texture: "entity/chest/trapped" },
  ender_chest: { model: chestModel, texture: "entity/chest/ender" },
  conduit: { model: conduitModel, texture: "entity/conduit/base", cutout: true },
  shulker_box: {
    model: shulker_boxModel,
    texture: "entity/shulker/shulker",
    transform: TRANSFORMS.shulker_box,
    cutout: true,
  },
  white_banner: { model: bannerModel, texture: "entity/banner/base", transform: TRANSFORMS.banner },
};

for (const wood of SIGN_WOODS) {
  TILE_ENTITIES[`${wood}_sign`] = {
    model: signModel,
    texture: `block/${wood}_sign`,
    transform: TRANSFORMS.sign,
  };
}

/** Look up a tile-entity definition by block name (with or without a "minecraft:" namespace). */
export function getTileEntity(name: string): TileEntityDef | undefined {
  const colon = name.indexOf(":");
  const bare = colon === -1 ? name : name.slice(colon + 1);
  return TILE_ENTITIES[bare];
}
