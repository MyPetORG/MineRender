// src/renderers/skin/geometry.ts
import * as THREE from "three";
import { SKIN_PARTS } from "../../formats/skinLayout";
import {
  SKIN_POSITIONS,
  SKIN_OVERLAY_POSITIONS,
  scaleUv,
  type FacePositions,
  type UvBox,
} from "../../formats/uv";

// BoxGeometry faces are ordered +x, -x, +y, -y, +z, -z. With the model facing the
// camera (face on +z), the player's RIGHT side is on -x (camera's left) and LEFT on +x.
const FACE_ORDER: Array<keyof FacePositions> = ["left", "right", "top", "bottom", "front", "back"];
const TEX = 64;

function applyUv(geometry: THREE.BoxGeometry, faces: FacePositions): void {
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  // BoxGeometry groups its 6 faces in the order +x,-x,+y,-y,+z,-z = right,left,top,bottom,front,back.
  // NOTE: per-face flipX/flipY from UvBox are not yet applied here — UV corners use a fixed pattern.
  // TODO: UvBox has no flipY; v1 bottom faces used flipY — extend UvBox + apply here when face-accurate UVs are needed.
  FACE_ORDER.forEach((faceName, faceIndex) => {
    const box: UvBox = faces[faceName];
    const [u0, v0, u1, v1] = scaleUv(box, TEX, TEX);
    const base = faceIndex * 4;
    // Two triangles share 4 verts per face in BoxGeometry's uv layout.
    uv.setXY(base + 0, u0, 1 - v0);
    uv.setXY(base + 1, u1, 1 - v0);
    uv.setXY(base + 2, u0, 1 - v1);
    uv.setXY(base + 3, u1, 1 - v1);
  });
  uv.needsUpdate = true;
}

// How much larger each second-layer box is than its base part (total, split across both
// sides). Keeps the overlay just outside the base so it doesn't z-fight.
const OVERLAY_INFLATE = 0.5;

function buildPartMesh(
  name: string,
  size: [number, number, number],
  position: [number, number, number],
  faces: FacePositions,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  applyUv(geometry, faces);
  const material = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.5 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  return mesh;
}

export function buildSkinGeometry(slim: boolean): THREE.Group {
  const group = new THREE.Group();
  for (const part of SKIN_PARTS) {
    const [w, h, d] = part.size;
    const armW = slim && (part.name === "leftArm" || part.name === "rightArm") ? 3 : w;
    // Base layer.
    group.add(buildPartMesh(part.name, [armW, h, d], part.position, SKIN_POSITIONS[part.name]));
    // Second/overlay layer (hat, jacket, sleeves, trousers): same position, slightly inflated,
    // transparent so the base shows through where the overlay texture is empty.
    group.add(
      buildPartMesh(
        `${part.name}Overlay`,
        [armW + OVERLAY_INFLATE, h + OVERLAY_INFLATE, d + OVERLAY_INFLATE],
        part.position,
        SKIN_OVERLAY_POSITIONS[part.name],
      ),
    );
  }
  return group;
}
