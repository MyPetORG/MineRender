// src/renderers/skin/geometry.ts
import * as THREE from "three";
import { SKIN_PARTS } from "../../formats/skinLayout";
import {
  SKIN_POSITIONS,
  SKIN_OVERLAY_POSITIONS,
  scaleUv,
  mirrorFacesX,
  type FacePositions,
  type UvBox,
} from "../../formats/uv";

// BoxGeometry faces are ordered +x, -x, +y, -y, +z, -z. With the model facing the
// camera (face on +z), the player's RIGHT side is on -x (camera's left) and LEFT on +x.
const FACE_ORDER: Array<keyof FacePositions> = ["left", "right", "top", "bottom", "front", "back"];

function applyUv(geometry: THREE.BoxGeometry, faces: FacePositions, texHeight: number): void {
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  // BoxGeometry groups its 6 faces in the order +x,-x,+y,-y,+z,-z = right,left,top,bottom,front,back.
  // Pixel coords are in the 64-wide space; the height divisor is 64 (modern) or 32 (legacy skins).
  FACE_ORDER.forEach((faceName, faceIndex) => {
    const box: UvBox = faces[faceName];
    let [u0, v0, u1, v1] = scaleUv(box, 64, texHeight);
    if (box.flipX) [u0, u1] = [u1, u0]; // mirror horizontally (legacy left-limb mirroring)
    if (box.flipY) [v0, v1] = [v1, v0]; // mirror vertically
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
  texHeight: number,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  applyUv(geometry, faces, texHeight);
  const material = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.5 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  return mesh;
}

// Cape UV regions in the 64x32 cape texture (the cape box is 10x16x1).
const CAPE_FACES: FacePositions = {
  top: { x: 1, y: 0, w: 10, h: 1 },
  bottom: { x: 11, y: 0, w: 10, h: 1 },
  left: { x: 11, y: 1, w: 1, h: 16 }, // +x edge
  right: { x: 0, y: 1, w: 1, h: 16 }, // -x edge
  front: { x: 12, y: 1, w: 10, h: 16 }, // +z (inner, toward the body)
  back: { x: 1, y: 1, w: 10, h: 16 }, // -z (outer, decorated)
};

/** Like applyUv but for the 64x32 cape texture. */
function applyCapeUv(geometry: THREE.BoxGeometry): void {
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  FACE_ORDER.forEach((faceName, faceIndex) => {
    const [u0, v0, u1, v1] = scaleUv(CAPE_FACES[faceName], 64, 32);
    const base = faceIndex * 4;
    uv.setXY(base + 0, u0, 1 - v0);
    uv.setXY(base + 1, u1, 1 - v0);
    uv.setXY(base + 2, u0, 1 - v1);
    uv.setXY(base + 3, u1, 1 - v1);
  });
  uv.needsUpdate = true;
}

/**
 * Build a cape mesh from a cape texture. Hangs on the body's back (-z), pivoting from the
 * shoulders and tilting slightly outward, matching the in-game cape pose.
 */
export function buildCape(texture: THREE.Texture): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(10, 16, 1);
  applyCapeUv(geometry);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.5 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "cape";
  // Body top-back is at (0, 6, -2). Hang the 16-tall cape from there, tilted ~8° outward.
  mesh.position.set(0, -2, -2.5);
  mesh.rotation.x = THREE.MathUtils.degToRad(8);
  return mesh;
}

/**
 * Build the player model. `texHeight` is the skin texture's pixel height: 64 (modern) or 32 (the
 * legacy pre-1.8 layout). A 64x32 skin has no left arm/leg regions and only the hat overlay, so we
 * mirror the right limbs' UVs onto the left and skip the body/limb second layers.
 */
export function buildSkinGeometry(
  slim: boolean,
  texHeight = 64,
  skipHatOverlay = false,
): THREE.Group {
  const legacy = texHeight === 32;
  const group = new THREE.Group();
  for (const part of SKIN_PARTS) {
    const [w, h, d] = part.size;
    const armW = slim && (part.name === "leftArm" || part.name === "rightArm") ? 3 : w;
    // Legacy skins lack left-limb regions — mirror the right limb's UVs onto the left.
    const baseFaces =
      legacy && part.name === "leftArm"
        ? mirrorFacesX(SKIN_POSITIONS.rightArm)
        : legacy && part.name === "leftLeg"
          ? mirrorFacesX(SKIN_POSITIONS.rightLeg)
          : SKIN_POSITIONS[part.name];
    // Base layer.
    group.add(buildPartMesh(part.name, [armW, h, d], part.position, baseFaces, texHeight));
    // Second/overlay layer (hat, jacket, sleeves, trousers): same position, slightly inflated,
    // transparent so the base shows through where the overlay texture is empty. Legacy skins only
    // have the hat; skipHatOverlay also drops the hat when a legacy skin's hat region is fully
    // opaque — matching Minecraft's legacy loader, which transparentizes a completely-opaque outer
    // head layer (otherwise it renders as a solid shell over the head, e.g. Notch).
    if (legacy && part.name !== "head") continue;
    if (skipHatOverlay && part.name === "head") continue;
    group.add(
      buildPartMesh(
        `${part.name}Overlay`,
        [armW + OVERLAY_INFLATE, h + OVERLAY_INFLATE, d + OVERLAY_INFLATE],
        part.position,
        SKIN_OVERLAY_POSITIONS[part.name],
        texHeight,
      ),
    );
  }
  return group;
}
