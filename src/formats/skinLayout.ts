import type { FacePositions } from "./uv";

/** Box dimensions (in Minecraft model units) for each skin part. */
export interface SkinPart {
  name: "head" | "body" | "rightArm" | "leftArm" | "rightLeg" | "leftLeg";
  size: [number, number, number];     // w, h, d
  position: [number, number, number]; // center offset
}

export const SKIN_PARTS: SkinPart[] = [
  { name: "head",     size: [8, 8, 8],  position: [0, 10, 0] },
  { name: "body",     size: [8, 12, 4], position: [0, 0, 0] },
  { name: "rightArm", size: [4, 12, 4], position: [-6, 0, 0] },
  { name: "leftArm",  size: [4, 12, 4], position: [6, 0, 0] },
  { name: "rightLeg", size: [4, 12, 4], position: [-2, -12, 0] },
  { name: "leftLeg",  size: [4, 12, 4], position: [2, -12, 0] },
];

export type { FacePositions };
