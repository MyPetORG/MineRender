export interface UvBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Mirror this face's UVs horizontally (used to mirror a right limb onto the left). */
  flipX?: boolean;
  /** Mirror this face's UVs vertically. */
  flipY?: boolean;
}

/** Mirror a part's face positions across X (swap left/right, toggle flipX) — for legacy left limbs. */
export function mirrorFacesX(faces: FacePositions): FacePositions {
  const m = (b: UvBox): UvBox => ({ ...b, flipX: !b.flipX });
  return {
    left: m(faces.right),
    right: m(faces.left),
    front: m(faces.front),
    back: m(faces.back),
    top: m(faces.top),
    bottom: m(faces.bottom),
  };
}
export interface FacePositions {
  left: UvBox;
  right: UvBox;
  top: UvBox;
  bottom: UvBox;
  front: UvBox;
  back: UvBox;
}

/** Returns [u0, v0, u1, v1] normalized to 0..1 (origin top-left, matching MC layout). */
export function scaleUv(
  box: UvBox,
  textureW: number,
  textureH: number,
): [number, number, number, number] {
  return [
    box.x / textureW,
    box.y / textureH,
    (box.x + box.w) / textureW,
    (box.y + box.h) / textureH,
  ];
}

// Standard Minecraft 64x64 player-skin UV layout (pixel coords, origin top-left).
// Each part's 6 faces sample their region of the 64x64 texture. The 64x64 format
// gives left/right arms and legs their own (non-mirrored) regions.
export const SKIN_POSITIONS: Record<
  "head" | "body" | "rightArm" | "leftArm" | "rightLeg" | "leftLeg",
  FacePositions
> = {
  // Head (8x8x8)
  head: {
    top: { x: 8, y: 0, w: 8, h: 8 },
    bottom: { x: 16, y: 0, w: 8, h: 8 },
    right: { x: 0, y: 8, w: 8, h: 8 },
    front: { x: 8, y: 8, w: 8, h: 8 },
    left: { x: 16, y: 8, w: 8, h: 8 },
    back: { x: 24, y: 8, w: 8, h: 8 },
  },
  // Body (8 wide x 12 tall x 4 deep)
  body: {
    top: { x: 20, y: 16, w: 8, h: 4 },
    bottom: { x: 28, y: 16, w: 8, h: 4 },
    right: { x: 16, y: 20, w: 4, h: 12 },
    front: { x: 20, y: 20, w: 8, h: 12 },
    left: { x: 28, y: 20, w: 4, h: 12 },
    back: { x: 32, y: 20, w: 8, h: 12 },
  },
  // Right arm (4x12x4)
  rightArm: {
    top: { x: 44, y: 16, w: 4, h: 4 },
    bottom: { x: 48, y: 16, w: 4, h: 4 },
    right: { x: 40, y: 20, w: 4, h: 12 },
    front: { x: 44, y: 20, w: 4, h: 12 },
    left: { x: 48, y: 20, w: 4, h: 12 },
    back: { x: 52, y: 20, w: 4, h: 12 },
  },
  // Left arm (4x12x4) — own region in the 64x64 layout
  leftArm: {
    top: { x: 36, y: 48, w: 4, h: 4 },
    bottom: { x: 40, y: 48, w: 4, h: 4 },
    right: { x: 32, y: 52, w: 4, h: 12 },
    front: { x: 36, y: 52, w: 4, h: 12 },
    left: { x: 40, y: 52, w: 4, h: 12 },
    back: { x: 44, y: 52, w: 4, h: 12 },
  },
  // Right leg (4x12x4)
  rightLeg: {
    top: { x: 4, y: 16, w: 4, h: 4 },
    bottom: { x: 8, y: 16, w: 4, h: 4 },
    right: { x: 0, y: 20, w: 4, h: 12 },
    front: { x: 4, y: 20, w: 4, h: 12 },
    left: { x: 8, y: 20, w: 4, h: 12 },
    back: { x: 12, y: 20, w: 4, h: 12 },
  },
  // Left leg (4x12x4) — own region in the 64x64 layout
  leftLeg: {
    top: { x: 20, y: 48, w: 4, h: 4 },
    bottom: { x: 24, y: 48, w: 4, h: 4 },
    right: { x: 16, y: 52, w: 4, h: 12 },
    front: { x: 20, y: 52, w: 4, h: 12 },
    left: { x: 24, y: 52, w: 4, h: 12 },
    back: { x: 28, y: 52, w: 4, h: 12 },
  },
};

type SkinPartName = keyof typeof SKIN_POSITIONS;

// Where each part's second/overlay layer lives in the 64x64 texture, expressed as the
// pixel offset added to the base region (hat = head+(32,0), jacket = body+(0,16), …).
const OVERLAY_OFFSET: Record<SkinPartName, [number, number]> = {
  head: [32, 0],
  body: [0, 16],
  rightArm: [0, 16],
  leftArm: [16, 0],
  rightLeg: [0, 16],
  leftLeg: [-16, 0],
};

function offsetFaces(faces: FacePositions, dx: number, dy: number): FacePositions {
  const o = (b: UvBox): UvBox => ({ ...b, x: b.x + dx, y: b.y + dy });
  return {
    left: o(faces.left),
    right: o(faces.right),
    top: o(faces.top),
    bottom: o(faces.bottom),
    front: o(faces.front),
    back: o(faces.back),
  };
}

/** Second-layer (hat/jacket/sleeve/trouser) UV regions, derived from the base regions. */
export const SKIN_OVERLAY_POSITIONS = Object.fromEntries(
  (Object.keys(SKIN_POSITIONS) as SkinPartName[]).map((k) => [
    k,
    offsetFaces(SKIN_POSITIONS[k], OVERLAY_OFFSET[k][0], OVERLAY_OFFSET[k][1]),
  ]),
) as Record<SkinPartName, FacePositions>;
