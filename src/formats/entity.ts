// src/formats/entity.ts
// Pure entity model parsing. Ported from v1 src/entity/index.js
// (mergeParents/mergeParents_/overwriteMerge). No DOM, no Three.js.

export type FaceUv = [number, number, number, number]; // [x1, y1, x2, y2]

export interface EntityCubeUv {
  left: FaceUv;
  right: FaceUv;
  top: FaceUv;
  bottom: FaceUv;
  front: FaceUv;
  back: FaceUv;
}

export interface EntityCube {
  origin: [number, number, number];
  size: [number, number, number];
  uv: EntityCubeUv;
  mirror?: boolean;
}

export interface EntityGroup {
  name: string;
  pivot?: [number, number, number];
  pos?: [number, number, number];
  rotation?: [number, number, number];
  mirror?: boolean;
  cubes: EntityCube[];
}

export interface EntityModelJson {
  parent?: string;
  groups?: EntityGroup[];
}

export interface ResolvedEntityModel {
  groups: EntityGroup[];
}

export type EntityModelLoader = (name: string) => Promise<EntityModelJson>;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Deep-merge two model JSON objects, child over parent.
 * Arrays are overwritten wholesale (v1 `overwriteMerge`: source replaces destination).
 */
function mergeOverwrite(
  parent: Record<string, unknown>,
  child: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...parent };
  for (const [key, value] of Object.entries(child)) {
    const prev = out[key];
    if (isPlainObject(value) && isPlainObject(prev)) {
      out[key] = mergeOverwrite(prev, value);
    } else {
      // Arrays and primitives: child wins outright.
      out[key] = value;
    }
  }
  return out;
}

/**
 * Walk the entity model's `parent` chain root-first, merging each level with the
 * next so child fields overwrite parent fields. Ported from v1 mergeParents_.
 */
export async function resolveEntityModel(
  name: string,
  load: EntityModelLoader,
): Promise<ResolvedEntityModel> {
  const chain: EntityModelJson[] = [];
  let current: string | undefined = name;
  const visited = new Set<string>();
  while (current && !visited.has(current)) {
    visited.add(current);
    const json: EntityModelJson = await load(current);
    chain.push(json);
    current = json.parent;
  }
  // Root-first so children (loaded first) merge last and win.
  chain.reverse();

  let merged: Record<string, unknown> = {};
  for (const json of chain) {
    merged = mergeOverwrite(merged, json as unknown as Record<string, unknown>);
  }
  delete merged.parent;

  const groups = (merged.groups as EntityGroup[] | undefined) ?? [];
  return { groups };
}
