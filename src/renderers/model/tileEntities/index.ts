// src/renderers/model/tileEntities/index.ts
// Registry of block-entity (tile-entity) blocks that have no block-model geometry and are instead
// drawn from a bundled entity model. ModelRender dispatches matching blocks here.
import type { EntityModelJson } from "../../../formats/entity";
import { chestModel } from "./generated/chest";
import { conduitModel } from "./conduit";

export interface TileEntityDef {
  /** Bundled entity-model geometry (box/UV format, 16 units = 1 block). */
  model: EntityModelJson;
  /** Texture path under `entity/`, e.g. "chest/normal" → entity/chest/normal.png. */
  texture: string;
  /** Optional Y rotation in degrees applied to the placed model. */
  rotateY?: number;
}

const TILE_ENTITIES: Record<string, TileEntityDef> = {
  // Chests share one geometry; only the texture differs.
  chest: { model: chestModel, texture: "chest/normal" },
  trapped_chest: { model: chestModel, texture: "chest/trapped" },
  ender_chest: { model: chestModel, texture: "chest/ender" },
  conduit: { model: conduitModel, texture: "conduit/base" },
};

/** Look up a tile-entity definition by block name (with or without a "minecraft:" namespace). */
export function getTileEntity(name: string): TileEntityDef | undefined {
  const colon = name.indexOf(":");
  const bare = colon === -1 ? name : name.slice(colon + 1);
  return TILE_ENTITIES[bare];
}
