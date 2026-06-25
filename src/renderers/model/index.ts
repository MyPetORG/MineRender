// src/renderers/model/index.ts
export { ModelRender, normalizeInput } from "./ModelRender";
export type { ModelRenderOptions, ModelInput } from "./ModelRender";
export { buildModelGroup, buildElementMesh, isPlaceholderMaterial } from "./geometry";
export { buildInstancedMesh, modelCacheKey, ModelInstanceCache } from "./instanceCache";
export type { Placement } from "./instanceCache";
export { getTileEntity, tileEntityNames, loadTileEntities } from "./tileEntities";
export type { TileEntityDef } from "./tileEntities";
