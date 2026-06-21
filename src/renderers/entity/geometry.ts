// src/renderers/entity/geometry.ts
import * as THREE from "three";
import type { EntityCube, EntityCubeUv, ResolvedEntityModel } from "../../formats/entity";

// Verbatim from v1 src/entity/index.js FACE_ORDER.
export const ENTITY_FACE_ORDER: ReadonlyArray<keyof EntityCubeUv> = [
  "left",
  "right",
  "top",
  "bottom",
  "front",
  "back",
];

/**
 * Port of v1 applyCubeTextureToGeometry. Writes per-face UVs into the
 * BufferGeometry `uv` attribute (v1 used the removed faceVertexUvs API).
 *
 * Defensive: if `uv` is undefined or a face entry is missing, that face's UV
 * slots are zeroed rather than throwing.
 */
export function applyEntityUv(
  geometry: THREE.BoxGeometry,
  uv: EntityCubeUv | undefined,
  textureW: number,
  textureH: number,
  mirror: boolean,
  textureScale: number,
): void {
  const uvAttr = geometry.getAttribute("uv") as THREE.BufferAttribute;
  const w = textureW;
  const h = textureH;

  ENTITY_FACE_ORDER.forEach((face, faceIndex) => {
    const base = faceIndex * 4;

    // Defensive: skip (zero-fill) if uv map or this face entry is absent.
    const box = uv?.[face];
    if (!box) {
      for (let v = 0; v < 4; v++) {
        uvAttr.setXY(base + v, 0, 0);
      }
      return;
    }

    // box = [x1, y1, x2, y2] pixel rect (origin top-left). Normalize; v is flipped to
    // 1-v because the texture is loaded with imageOrientation:flipY (Three's default
    // convention that this UV code assumes).
    const u0 = (box[0] * textureScale) / w;
    const v0 = (box[1] * textureScale) / h;
    const u1 = (box[2] * textureScale) / w;
    const v1 = (box[3] * textureScale) / h;

    // BoxGeometry stores each face's 4 verts in Z-order: top-left, top-right,
    // bottom-left, bottom-right. Assign UVs to match (same scheme as SkinRender).
    // `mirror` swaps the horizontal (U) extent for mirrored parts.
    const left = mirror ? u1 : u0;
    const right = mirror ? u0 : u1;
    uvAttr.setXY(base + 0, left, 1 - v0);
    uvAttr.setXY(base + 1, right, 1 - v0);
    uvAttr.setXY(base + 2, left, 1 - v1);
    uvAttr.setXY(base + 3, right, 1 - v1);
  });

  uvAttr.needsUpdate = true;
}

/**
 * Port of v1 createCube + its UV application.
 *
 * Defensive: if `cube.uv` is undefined (malformed cube), UV slots are zeroed.
 */
export function buildEntityCube(
  cube: EntityCube,
  name: string,
  textureW: number,
  textureH: number,
  groupMirror: boolean,
  textureScale: number,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(cube.size[0], cube.size[1], cube.size[2]);
  applyEntityUv(geometry, cube.uv, textureW, textureH, cube.mirror ?? groupMirror, textureScale);
  const material = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.5,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  return mesh;
}

/**
 * Port of v1 renderEntity: one Object3D per group (pivot translate + rotation),
 * one container per cube (origin translate, pivot back-translate, cube centering).
 *
 * Defensive: groups with missing/empty cubes arrays are skipped gracefully.
 */
export function buildEntityModel(
  model: ResolvedEntityModel,
  textureW: number,
  textureH: number,
  textureScale: number,
): THREE.Object3D {
  const root = new THREE.Object3D();

  for (const group of model.groups) {
    const groupObj = new THREE.Object3D();
    groupObj.name = group.name;

    if (group.pivot) {
      groupObj.applyMatrix4(
        new THREE.Matrix4().makeTranslation(group.pivot[0], group.pivot[1], group.pivot[2]),
      );
    }

    if (group.rotation && group.rotation.length === 3) {
      groupObj.rotation.set(group.rotation[0], group.rotation[1], group.rotation[2]);
    }

    const px = group.pivot?.[0] ?? 0;
    const py = group.pivot?.[1] ?? 0;
    const pz = group.pivot?.[2] ?? 0;

    const cubes = group.cubes ?? [];
    cubes.forEach((cube, i) => {
      const container = new THREE.Object3D();

      // Place the cube's CENTRE at (origin + size/2), depth-independently, relative to the
      // group pivot (groupObj is translated by pivot, so subtract it here). This is the
      // standard skeletal-model placement; the old v1 math pushed each cube out by its own
      // depth, which misaligned cubes of differing depth (e.g. a creeper's 8-deep head on a
      // 4-deep body).
      container.position.set(
        cube.origin[0] + cube.size[0] / 2 - px,
        cube.origin[1] + cube.size[1] / 2 - py,
        cube.origin[2] + cube.size[2] / 2 - pz,
      );

      const mesh = buildEntityCube(
        cube,
        `${group.name}_${i}`,
        textureW,
        textureH,
        group.mirror ?? false,
        textureScale,
      );

      container.add(mesh);
      groupObj.add(container);
    });

    root.add(groupObj);
  }

  return root;
}
