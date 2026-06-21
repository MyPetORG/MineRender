// src/formats/elements.ts
import type { ModelElement, ModelFace, ElementRotation, ResolvedModel } from "./model";

export type FaceDir = "north" | "south" | "east" | "west" | "up" | "down";

export interface FaceGeometry {
  dir: FaceDir;
  /** Texture key without the leading '#'. */
  textureRef: string;
  /** UV in 0..16 model space: [x0, y0, x1, y1]. */
  uv: [number, number, number, number];
  /** Face texture rotation in degrees (0/90/180/270). */
  rotation: number;
  /** True when the face carries a biome tint (model `tintindex`). Absent = untinted. */
  tinted?: boolean;
}

export interface ElementGeometry {
  from: [number, number, number];
  to: [number, number, number];
  size: [number, number, number];
  center: [number, number, number];
  rotation?: ElementRotation;
  faces: FaceGeometry[];
}

const FACE_DIRS: FaceDir[] = ["north", "south", "east", "west", "up", "down"];

/**
 * Default per-face UV when a face omits `uv`.
 * Ported verbatim from v1 src/model/index.js `fallbackFaces` (lines ~505-530),
 * derived from net.minecraft.client.renderer.block.model.BlockPart.
 */
export function defaultFaceUv(
  dir: FaceDir,
  from: [number, number, number],
  to: [number, number, number],
): [number, number, number, number] {
  switch (dir) {
    case "down":
      return [from[0], 16 - to[2], to[0], 16 - from[2]];
    case "up":
      return [from[0], from[2], to[0], to[2]];
    case "north":
      return [16 - to[0], 16 - to[1], 16 - from[0], 16 - from[1]];
    case "south":
      return [from[0], 16 - to[1], to[0], 16 - from[1]];
    case "west":
      return [from[2], 16 - to[1], to[2], 16 - from[2]];
    case "east":
      return [16 - to[2], 16 - to[1], 16 - from[2], 16 - from[1]];
  }
}

/** Strip a single leading '#' from a texture reference. */
function stripRef(texture: string): string {
  return texture.startsWith("#") ? texture.slice(1) : texture;
}

export function elementToGeometry(el: ModelElement): ElementGeometry {
  const size: [number, number, number] = [
    el.to[0] - el.from[0],
    el.to[1] - el.from[1],
    el.to[2] - el.from[2],
  ];
  // v1 translates the box to (size/2 + from) — i.e. the element's center.
  const center: [number, number, number] = [
    el.from[0] + size[0] / 2,
    el.from[1] + size[1] / 2,
    el.from[2] + size[2] / 2,
  ];

  const faces: FaceGeometry[] = [];
  for (const dir of FACE_DIRS) {
    const face: ModelFace | undefined = el.faces[dir];
    if (!face) continue; // only emit defined faces (v1 skips missing faces)
    faces.push({
      dir,
      textureRef: stripRef(face.texture),
      uv: face.uv ?? defaultFaceUv(dir, el.from, el.to),
      rotation: face.rotation ?? 0,
      tinted: (face.tintindex ?? -1) >= 0,
    });
  }

  return { from: el.from, to: el.to, size, center, rotation: el.rotation, faces };
}

export function elementsToGeometries(resolved: ResolvedModel): ElementGeometry[] {
  return resolved.elements.map(elementToGeometry);
}
