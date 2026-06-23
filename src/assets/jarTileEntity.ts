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

const CLIENT = "net/minecraft/client/";

/** Where a block entity's geometry + transform live in Mojang's code (names only — no designs). */
export interface TileEntitySource {
  /** Layer-builder class + method (+ optional method args, e.g. a banner's standing/wall boolean). */
  geom: { cls: string; method: string; args?: number[] };
  /** Renderer Matrix4f transform method, e.g. { cls: "renderer/blockentity/SkullBlockRenderer", method: "createGroundTransformation" }. */
  transform?: { cls: string; method: string };
  /** Model whose setupAnim imposes a root flip (e.g. the copper golem statue). */
  setupAnim?: { cls: string };
  /** Part names to drop (e.g. the shulker box doesn't render the mob model's "head"). */
  skipParts?: string[];
  /** Extra layer methods whose groups are merged in (e.g. the decorated pot's base + sides layers). */
  layers?: { cls: string; method: string; args?: number[] }[];
}

export interface ResolvedTileEntity {
  model: EntityModelJson;
  transform: TransformOp[];
}

/** Fetch the named classes and reconstruct a block entity's geometry + transform from bytecode. */
export async function resolveTileEntity(
  src: TileEntitySource,
  jar: JarSource,
): Promise<ResolvedTileEntity> {
  const geomClass = parseJavaClass(await jar.classBytes(CLIENT + src.geom.cls + ".class"));
  const groups = entityGroupsFromClass(geomClass, src.geom.method, {
    skipParts: src.skipParts,
    args: src.geom.args,
  }).groups;
  for (const layer of src.layers ?? []) {
    const lc = parseJavaClass(await jar.classBytes(CLIENT + layer.cls + ".class"));
    groups.push(...entityGroupsFromClass(lc, layer.method, { args: layer.args }).groups);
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

  return { model: { groups }, transform };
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
