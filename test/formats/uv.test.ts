import { describe, it, expect } from "vitest";
import { scaleUv, SKIN_POSITIONS, mirrorFacesX } from "../../src/formats/uv";

describe("scaleUv", () => {
  it("normalizes a UV box against texture dimensions", () => {
    expect(scaleUv({ x: 8, y: 8, w: 8, h: 8 }, 64, 64)).toEqual([0.125, 0.125, 0.25, 0.25]);
  });
});

describe("SKIN_POSITIONS", () => {
  it("defines all six faces for the head", () => {
    const head = SKIN_POSITIONS.head;
    expect(Object.keys(head).sort()).toEqual(
      ["back", "bottom", "front", "left", "right", "top"]
    );
  });
});

describe("mirrorFacesX", () => {
  it("swaps left<->right and toggles flipX on every face (for legacy left limbs)", () => {
    const m = mirrorFacesX(SKIN_POSITIONS.rightArm);
    // new left/right come from the opposite source face, each with flipX toggled on.
    expect(m.left).toEqual({ ...SKIN_POSITIONS.rightArm.right, flipX: true });
    expect(m.right).toEqual({ ...SKIN_POSITIONS.rightArm.left, flipX: true });
    expect(m.front.flipX).toBe(true);
    expect(m.back.flipX).toBe(true);
    // region (x/y/w/h) is unchanged — only the orientation flips.
    expect(m.front).toMatchObject({ ...SKIN_POSITIONS.rightArm.front, flipX: true });
  });
});
