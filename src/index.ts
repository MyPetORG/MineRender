export const VERSION = "2.0.0-alpha.0";

export { Render } from "./core/index";
export type {
  RenderOptions,
  RenderType,
  CameraOptions,
  ControlsOptions,
  CanvasOptions,
  MineRenderUserData,
  DeepPartial,
} from "./core/index";

export { SkinRender } from "./renderers/skin/index";
export type { SkinRenderOptions } from "./renderers/skin/index";

export { ModelRender } from "./renderers/model/index";
export type { ModelRenderOptions, ModelInput } from "./renderers/model/index";

export { EntityRender } from "./renderers/entity/index";
export type { EntityRenderOptions, EntityInput } from "./renderers/entity/index";

export { GuiRender, recipe } from "./renderers/gui/index";
export type {
  GuiRenderOptions,
  GuiLayer,
  Recipe,
  ShapedRecipe,
  ShapelessRecipe,
} from "./renderers/gui/index";

export { CombinedRender } from "./renderers/combined/index";
export type { CombinedRenderOptions } from "./renderers/combined/index";

export { parseNbt, loadNbt, structureToModels, schematicToModels } from "./formats/nbt";
export type { BlockPlacement, NbtRoot } from "./formats/nbt";

export { McAssetCloudSource, MC_VERSION } from "./assets/source";
export type { AssetSource } from "./assets/source";

export { AssetLoadError } from "./assets/errors";
