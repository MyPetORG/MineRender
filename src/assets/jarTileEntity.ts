// src/assets/jarTileEntity.ts
// Resolve a block entity's geometry + placement transform at runtime from Mojang's client.jar, so
// none of it is bundled. A spec only names WHERE each piece lives in Mojang's code (class + method
// references — facts, not designs); the geometry and transform VALUES are extracted from the fetched
// bytecode. Ties together jarSource (fetch/inflate) + jarModel (bytecode → geometry/transform).

import { JarSource, resolveClientJar } from "./jarSource";
import {
  parseJavaClass,
  entityGroupsFromClass,
  transformOpsFromMethod,
  rootSetupOps,
  type TransformOp,
} from "../formats/jarModel";
import type { EntityModelJson } from "../formats/entity";
import { deriveBlockEntities, type DerivedBlockEntities } from "./deriveBlockEntities";

const CLIENT = "net/minecraft/client/";

/**
 * A geometry layer to extract. Either explicit (the Mojang class + method are named directly) or
 * DERIVED: name only the renderer + a `layer` selector, and the class + method are discovered from the
 * jar's registries (deriveBlockEntities) so Mojang's class paths aren't hardcoded.
 */
export type GeomSpec =
  | { cls: string; method: string; args?: number[] }
  | { renderer: string; layer: string; args?: number[] };

function isDerived(g: GeomSpec): g is { renderer: string; layer: string; args?: number[] } {
  return "renderer" in g;
}

/** Resolve a derived spec → its concrete { cls, method } via the jar-derived registry. */
function pickGeom(
  derived: DerivedBlockEntities,
  g: { renderer: string; layer: string; args?: number[] },
): { cls: string; method: string; args?: number[] } {
  const methods = derived.rendererGeom.get(g.renderer) ?? [];
  const hit =
    methods.find((m) => m.method === g.layer) ??
    methods.find((m) => m.method.toLowerCase().includes(g.layer.toLowerCase()));
  if (!hit) throw new Error(`no derived geometry for renderer ${g.renderer} / layer "${g.layer}"`);
  return { cls: hit.cls, method: hit.method, args: g.args };
}

/** Where a block entity's geometry + transform live in Mojang's code (names only — no designs). */
export interface TileEntitySource {
  /** Layer-builder geometry — explicit (class+method) or derived (renderer+layer); see {@link GeomSpec}. */
  geom: GeomSpec;
  /** Renderer Matrix4f transform method, e.g. { cls: "renderer/blockentity/SkullBlockRenderer", method: "createGroundTransformation" }. */
  transform?: { cls: string; method: string };
  /** Model whose setupAnim imposes a root flip (e.g. the copper golem statue). */
  setupAnim?: { cls: string };
  /** Part names to drop (e.g. the shulker box doesn't render the mob model's "head"). */
  skipParts?: string[];
  /** Extra layer methods whose groups are merged in (e.g. the decorated pot's base + sides layers). */
  layers?: GeomSpec[];
}

export interface ResolvedTileEntity {
  model: EntityModelJson;
  transform: TransformOp[];
  /** The renderer's single block-entity-atlas texture (entity/…), when it has exactly one — derived. */
  texture?: string;
}

/** Fetch the named classes and reconstruct a block entity's geometry + transform from bytecode. */
export async function resolveTileEntity(
  src: TileEntitySource,
  jar: JarSource,
): Promise<ResolvedTileEntity> {
  // Resolve any derived (renderer-based) geometry specs from the jar registries once.
  const usesDerived = isDerived(src.geom) || (src.layers?.some(isDerived) ?? false);
  const derived = usesDerived ? await deriveBlockEntities(jar) : null;
  const concrete = (g: GeomSpec) => (isDerived(g) ? pickGeom(derived!, g) : g);

  const geom = concrete(src.geom);
  const geomClass = parseJavaClass(await jar.classBytes(CLIENT + geom.cls + ".class"));
  const groups = entityGroupsFromClass(geomClass, geom.method, {
    skipParts: src.skipParts,
    args: geom.args,
  }).groups;
  for (const layer of src.layers ?? []) {
    const l = concrete(layer);
    const lc = parseJavaClass(await jar.classBytes(CLIENT + l.cls + ".class"));
    groups.push(...entityGroupsFromClass(lc, l.method, { args: l.args }).groups);
  }

  let transform: TransformOp[] = [];
  if (src.transform) {
    const cls = parseJavaClass(await jar.classBytes(CLIENT + src.transform.cls + ".class"));
    transform = transformOpsFromMethod(cls, src.transform.method);
  }
  if (src.setupAnim) {
    const cls = parseJavaClass(await jar.classBytes(CLIENT + src.setupAnim.cls + ".class"));
    transform = [...transform, ...rootSetupOps(cls)];
  }

  // A negative-Y-scale (180° flip) inverts the side faces' texture V; compensate by swapping each
  // cube's side-face V, exactly as the offline extractor does.
  if (transform.some((op) => op[0] === "s" && op[2] < 0)) {
    for (const g of groups) {
      for (const cube of g.cubes) {
        for (const face of ["left", "right", "front", "back"] as const) {
          const uv = cube.uv[face];
          [uv[1], uv[3]] = [uv[3], uv[1]];
        }
      }
    }
  }

  // When the geometry spec is derived (renderer-based), the renderer may reference exactly one
  // block-entity texture — surface it so the registry can omit a hardcoded texture string.
  let texture: string | undefined;
  if (derived && isDerived(src.geom)) {
    const tex = derived.rendererTexture.get(src.geom.renderer) ?? [];
    if (tex.length === 1) texture = tex[0];
  }

  return { model: { groups }, transform, texture };
}

/** A JarSource for a Minecraft version, resolving the client.jar URL via Mojang's manifest (cached). */
const jarByVersion = new Map<string, Promise<JarSource>>();
export function jarSourceFor(version: string): Promise<JarSource> {
  let p = jarByVersion.get(version);
  if (!p) {
    p = resolveClientJar(version).then(({ url, size }) => new JarSource(url, size));
    jarByVersion.set(version, p);
  }
  return p;
}
