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

export interface ModelJson {
  parent?: string;
  textures?: Record<string, string>;
  elements?: ModelElement[];
  ambientocclusion?: boolean;
  display?: ModelDisplay;
}
export interface ResolvedModel {
  textures: Record<string, string>;
  elements: ModelElement[];
  /** Merged item-display poses through the parent chain (undefined if none defined). */
  display?: ModelDisplay;
}
export type ModelLoader = (name: string) => Promise<ModelJson>;

/** Follow a `#ref` through the texture map until it lands on a concrete name. */
function deref(value: string, textures: Record<string, string>): string {
  let cur = value;
  const seen = new Set<string>();
  while (cur.startsWith("#") && !seen.has(cur)) {
    seen.add(cur);
    const next = textures[cur.slice(1)];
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
  for (const json of chain) {
    if (json.textures) Object.assign(textures, json.textures);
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
  };
}
