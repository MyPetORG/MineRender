// Global/IIFE entry point for CDN <script> usage.
// All exports become properties of `window.MineRender` via the IIFE build's `name: "MineRender"`.

export { VERSION } from "./index";
export { Render } from "./core/index";

export { SkinRender } from "./renderers/skin/index";
export { ModelRender } from "./renderers/model/index";
export { EntityRender } from "./renderers/entity/index";
export { GuiRender } from "./renderers/gui/index";
export { CombinedRender } from "./renderers/combined/index";

export { McAssetCloudSource } from "./assets/source";
export { parseNbt, loadNbt, structureToModels, schematicToModels } from "./formats/nbt";
