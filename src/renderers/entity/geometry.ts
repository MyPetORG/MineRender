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

    // v1: tx = x * scale, ty = h - y * scale, then divide by texture size.
    const tx1 = (box[0] * textureScale) / w;
    const ty1 = (h - box[1] * textureScale) / h;
    const tx2 = (box[2] * textureScale) / w;
    const ty2 = (h - box[3] * textureScale) / h;

    let flipY = false;
    let flipX = false;

    if (mirror) flipX = true;
    if (face === "front" || face === "left" || face === "right") flipY = true;

    // v1 quad order: [(tx1,ty2),(tx1,ty1),(tx2,ty1),(tx2,ty2)].
    let quad: Array<[number, number]> = [
      [tx1, ty2],
      [tx1, ty1],
      [tx2, ty1],
      [tx2, ty2],
    ];

    if (flipY) {
      const t = quad.slice() as Array<[number, number]>;
      quad = [t[2]!, t[3]!, t[0]!, t[1]!];
    }
    if (flipX) {
      const t = quad.slice() as Array<[number, number]>;
      quad = [t[3]!, t[2]!, t[1]!, t[0]!];
    }

    for (let v = 0; v < 4; v++) {
      uvAttr.setXY(base + v, quad[v]![0], quad[v]![1]);
    }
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

    const cubes = group.cubes ?? [];
    cubes.forEach((cube, i) => {
      const container = new THREE.Object3D();

      // v1: translate by (origin.x, origin.y, -origin.z).
      container.applyMatrix4(
        new THREE.Matrix4().makeTranslation(cube.origin[0], cube.origin[1], -cube.origin[2]),
      );

      if (group.pivot) {
        container.applyMatrix4(
          new THREE.Matrix4().makeTranslation(-group.pivot[0], -group.pivot[1], -group.pivot[2]),
        );
      }

      const mesh = buildEntityCube(
        cube,
        `${group.name}_${i}`,
        textureW,
        textureH,
        group.mirror ?? false,
        textureScale,
      );

      // v1: push out along +z by depth, then center the cube.
      mesh.translateOnAxis(new THREE.Vector3(0, 0, 1), cube.size[2]);
      mesh.applyMatrix4(
        new THREE.Matrix4().makeTranslation(cube.size[0] / 2, cube.size[1] / 2, -cube.size[2] / 2),
      );

      container.add(mesh);
      groupObj.add(container);
    });

    root.add(groupObj);
  }

  return root;
}
