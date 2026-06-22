export interface ModelFace {
  texture: string;
  uv?: [number, number, number, number];
  cullface?: string;
  rotation?: number;
  /** Present (usually 0) on faces that take a biome tint (grass, leaves, water…). */
  tintindex?: number;
}
export interface ElementRotation {
  origin: [number, number, number];
  axis: "x" | "y" | "z";
  angle: number;
}
export interface ModelElement {
  from: [number, number, number];
  to: [number, number, number];
  faces: Record<string, ModelFace>;
  rotation?: ElementRotation;
  /** Whether the element gets directional face shading (default true). Torches etc. set false. */
  shade?: boolean;
}
/** One item-display pose (gui, ground, fixed, thirdperson/firstperson hands, head). Degrees. */
export interface ModelDisplayTransform {
  rotation?: [number, number, number];
  translation?: [number, number, number];
  scale?: [number, number, number];
}
export type ModelDisplay = Record<string, ModelDisplayTransform>;

/**
 * A texture value in a model's `textures` map. Usually a string (a texture path or a `#ref`), but
 * as of MC 26.2 it can also be an object carrying sprite metadata, e.g. stained glass:
 * `{ "sprite": "minecraft:block/red_stained_glass", "force_translucent": true }`.
 */
export type TextureValue = string | { sprite: string; force_translucent?: boolean };

export interface ModelJson {
  parent?: string;
  textures?: Record<string, TextureValue>;
  elements?: ModelElement[];
  ambientocclusion?: boolean;
  display?: ModelDisplay;
}
export interface ResolvedModel {
  textures: Record<string, string>;
  elements: ModelElement[];
  /** Merged item-display poses through the parent chain (undefined if none defined). */
  display?: ModelDisplay;
  /** A texture declared `force_translucent` (stained glass, tinted glass…): render blended, not opaque. */
  forceTranslucent?: boolean;
}
export type ModelLoader = (name: string) => Promise<ModelJson>;

/**
 * Follow a texture reference through the map until it lands on a concrete name. A ref is the usual
 * `#name`, or — as some 26.2 models write their faces (e.g. heavy_core: `"texture": "all"`) — a bare
 * name that is itself a key in the texture map. A bare value that is not a key is already concrete.
 */
function deref(value: string, textures: Record<string, string>): string {
  let cur = value;
  const seen = new Set<string>();
  while (!seen.has(cur)) {
    seen.add(cur);
    const next = textures[cur.startsWith("#") ? cur.slice(1) : cur];
    if (next === undefined) break;
    cur = next;
  }
  return cur;
}

export async function resolveModel(name: string, load: ModelLoader): Promise<ResolvedModel> {
  // Walk parent chain root-first so children override.
  const chain: ModelJson[] = [];
  let current: string | undefined = name;
  const visited = new Set<string>();
  while (current && !visited.has(current)) {
    // builtin/generated and builtin/entity are virtual markers, not model files — stop here.
    const norm = current.includes(":") ? current.slice(current.indexOf(":") + 1) : current;
    if (norm.startsWith("builtin/")) break;
    visited.add(current);
    const json = await load(current);
    chain.unshift(json);
    current = json.parent;
  }

  const textures: Record<string, string> = {};
  let elements: ModelElement[] = [];
  const display: ModelDisplay = {};
  let forceTranslucent = false;
  for (const json of chain) {
    if (json.textures) {
      // Normalise 26.2 texture objects ({ sprite, force_translucent }) down to their sprite path so
      // `deref` (and the renderer) keep seeing plain strings; remember if any forces translucency.
      for (const [key, value] of Object.entries(json.textures)) {
        if (typeof value === "string") {
          textures[key] = value;
        } else {
          textures[key] = value.sprite;
          if (value.force_translucent) forceTranslucent = true;
        }
      }
    }
    if (json.elements) elements = json.elements; // nearest-defined wins
    if (json.display) Object.assign(display, json.display); // per-context: child overrides parent
  }

  // Resolve face texture refs against the final texture map.
  const resolvedElements = elements.map((el) => ({
    ...el,
    faces: Object.fromEntries(
      Object.entries(el.faces).map(([dir, face]) => [
        dir,
        { ...face, texture: deref(face.texture, textures) },
      ]),
    ),
  }));

  return {
    textures,
    elements: resolvedElements,
    display: Object.keys(display).length ? display : undefined,
    forceTranslucent: forceTranslucent || undefined,
  };
}
