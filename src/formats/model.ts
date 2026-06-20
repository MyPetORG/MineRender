// Minimal ModelJson interface — Task 7 will expand this file with
// ModelElement, ModelFace, ResolvedModel, ModelLoader, and resolveModel.
// Do not add fields here; Task 7 owns the canonical definition.
export interface ModelJson {
  parent?: string;
  textures?: Record<string, string>;
  elements?: unknown[];
  ambientocclusion?: boolean;
}
