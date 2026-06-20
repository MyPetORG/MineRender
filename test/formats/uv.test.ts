import { describe, it, expect } from "vitest";
import { scaleUv, SKIN_POSITIONS } from "../../src/formats/uv";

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
