// src/renderers/model/index.ts
export { ModelRender, normalizeInput, isPlaceholderMaterial } from "./ModelRender";
export type { ModelRenderOptions, ModelInput } from "./ModelRender";
export { buildModelGroup, buildElementMesh } from "./geometry";
export { buildInstancedMesh, modelCacheKey, ModelInstanceCache } from "./instanceCache";
export type { Placement } from "./instanceCache";
