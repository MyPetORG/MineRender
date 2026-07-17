// src/renderers/gui/layout.ts
// Pure GUI plane layout math, ported from v1 src/gui/index.js Promise.all block.
// Three.js PlaneGeometry wiring is also here (buildGuiPlane) so Task 6 GuiRender
// can consume computed PlanedLayer objects directly.
import * as THREE from "three";
import type { Vec2 } from "../../formats/gui";

export interface GuiLayer {
  texture: string;
  textureScale?: number;
  uv?: [number, number, number, number];
  pos?: Vec2;
  name?: string;
  layer?: number;
  /** Pre-rendered source bitmap. When set, this is used instead of fetching `texture`. */
  image?: CanvasImageSource;
}

export interface PlanedLayer {
  name: string;
  width: number;
  height: number;
  offset: Vec2;
  layer?: number;
}

export interface GuiLayout {
  planes: PlanedLayer[];
  groupOffset: Vec2;
  /** Maximum layout width across all layers (used to compute the camera FOV). */
  width: number;
  /** Maximum layout height across all layers (used to compute the camera FOV). */
  height: number;
  cameraDistance: number;
}

/**
 * Compute plane sizes + offsets for each GUI layer.
 * Pure port of v1 src/gui/index.js Promise.all block: no DOM, no textures.
 *
 * @param layers   GUI layer descriptors.
 * @param imageSizes parallel array of [width, height] for each layer's source image.
 *                   Missing entries are silently skipped (defensive).
 */
export function layoutGui(layers: GuiLayer[], imageSizes: Vec2[]): GuiLayout {
  const planes: PlanedLayer[] = [];
  let w = 0;
  let h = 0;

  layers.forEach((layer, i) => {
    // Defensive: skip layers whose image size wasn't provided.
    const imgSize = imageSizes[i];
    if (!imgSize) return;

    const scale = layer.textureScale ?? 1;
    const [imgW, imgH] = imgSize;

    // v1: default uv to full image if uv isn't set.
    const uv = layer.uv ?? ([0, 0, imgW, imgH] as [number, number, number, number]);

    const uvW = (uv[2] - uv[0]) / scale;
    const uvH = (uv[3] - uv[1]) / scale;

    if (uvW > w) w = uvW;
    if (uvH > h) h = uvH;

    // v1: applyMatrix makeTranslation(uvW/2, uvH/2, 0)
    // then: if pos → makeTranslation(pos[0], -uvH - pos[1], 0)
    //       else  → makeTranslation(0, -uvH, 0)
    let ox = uvW / 2;
    let oy = uvH / 2;
    if (layer.pos) {
      ox += layer.pos[0];
      oy += -uvH - layer.pos[1];
    } else {
      oy += -uvH;
    }

    const name =
      (layer.texture ?? "").toLowerCase() + (layer.name ? `_${layer.name.toLowerCase()}` : "");

    planes.push({ name, width: uvW, height: uvH, offset: [ox, oy], layer: layer.layer });
  });

  // v1: planeGroup.applyMatrix makeTranslation(-w/2, h/2, 0)
  // v1: camera position z = max(w,h)
  return {
    planes,
    groupOffset: [-w / 2, h / 2],
    width: w,
    height: h,
    cameraDistance: Math.max(w, h),
  };
}

/**
 * Build a Three.js Mesh (PlaneGeometry) for a computed PlanedLayer.
 * The geometry UVs are the standard PlaneGeometry [0,1] defaults — textures
 * should be pre-cropped (as in v1) before being assigned to the material.
 *
 * @param planed  A PlanedLayer from layoutGui.
 * @param material Optional Three.js material; defaults to MeshBasicMaterial.
 */
export function buildGuiPlane(
  planed: PlanedLayer,
  material?: THREE.Material,
): THREE.Mesh<THREE.PlaneGeometry> {
  const geometry = new THREE.PlaneGeometry(planed.width, planed.height);
  const mat =
    material ?? new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = planed.name;
  mesh.position.set(planed.offset[0], planed.offset[1], 0);
  if (planed.layer !== undefined) {
    mesh.layers.set(planed.layer);
  }
  return mesh;
}
