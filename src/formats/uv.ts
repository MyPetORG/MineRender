// TODO: UvBox has no flipY; v1 bottom faces used flipY — extend UvBox + apply here when face-accurate UVs are needed
export interface UvBox { x: number; y: number; w: number; h: number; flipX?: boolean; }
export interface FacePositions {
  left: UvBox; right: UvBox; top: UvBox; bottom: UvBox; front: UvBox; back: UvBox;
}

/** Returns [u0, v0, u1, v1] normalized to 0..1 (origin top-left, matching MC layout). */
export function scaleUv(box: UvBox, textureW: number, textureH: number): [number, number, number, number] {
  return [box.x / textureW, box.y / textureH, (box.x + box.w) / textureW, (box.y + box.h) / textureH];
}

// Ported verbatim from v1 src/skin/texturePositions.js (64x32 layout, i.e. part[0]).
// flipX is included only where true; flipY is not part of UvBox and is omitted.
export const SKIN_POSITIONS: Record<
  "head" | "body" | "rightArm" | "leftArm" | "rightLeg" | "leftLeg",
  FacePositions
> = {
  head: {
    left:   { x: 0,  y: 16, w: 8, h: 8 },
    front:  { x: 8,  y: 16, w: 8, h: 8 },
    right:  { x: 16, y: 16, w: 8, h: 8 },
    back:   { x: 24, y: 16, w: 8, h: 8 },
    top:    { x: 8,  y: 24, w: 8, h: 8 },
    bottom: { x: 16, y: 24, w: 8, h: 8, flipX: true },
  },
  body: {
    left:   { x: 16, y: 0, w: 4, h: 12, flipX: true },
    front:  { x: 20, y: 0, w: 8, h: 12 },
    right:  { x: 28, y: 0, w: 4, h: 12, flipX: true },
    back:   { x: 32, y: 0, w: 8, h: 12 },
    top:    { x: 20, y: 12, w: 8, h: 4 },
    bottom: { x: 28, y: 12, w: 8, h: 4, flipX: true },
  },
  rightArm: {
    left:   { x: 40, y: 0, w: 4, h: 12 },
    front:  { x: 44, y: 0, w: 4, h: 12 },
    right:  { x: 48, y: 0, w: 4, h: 12 },
    back:   { x: 52, y: 0, w: 4, h: 12 },
    top:    { x: 44, y: 12, w: 4, h: 4 },
    bottom: { x: 48, y: 12, w: 4, h: 4, flipX: true },
  },
  leftArm: {
    left:   { x: 40, y: 0, w: 4, h: 12 },
    front:  { x: 44, y: 0, w: 4, h: 12 },
    right:  { x: 48, y: 0, w: 4, h: 12 },
    back:   { x: 52, y: 0, w: 4, h: 12 },
    top:    { x: 44, y: 12, w: 4, h: 4 },
    bottom: { x: 48, y: 12, w: 4, h: 4, flipX: true },
  },
  rightLeg: {
    left:   { x: 0, y: 0, w: 4, h: 12 },
    front:  { x: 4, y: 0, w: 4, h: 12 },
    right:  { x: 8, y: 0, w: 4, h: 12 },
    back:   { x: 12, y: 0, w: 4, h: 12 },
    top:    { x: 4, y: 12, w: 4, h: 4 },
    bottom: { x: 8, y: 12, w: 4, h: 4, flipX: true },
  },
  leftLeg: {
    left:   { x: 0,  y: 0, w: 4, h: 12 },
    front:  { x: 4,  y: 0, w: 4, h: 12 },
    right:  { x: 8,  y: 0, w: 4, h: 12 },
    back:   { x: 12, y: 0, w: 4, h: 12, flipX: true },
    top:    { x: 4,  y: 12, w: 4, h: 4 },
    bottom: { x: 8,  y: 12, w: 4, h: 4, flipX: true },
  },
};
