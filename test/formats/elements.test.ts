// test/formats/elements.test.ts
import { describe, it, expect } from "vitest";
import {
  defaultFaceUv,
  elementToGeometry,
  elementsToGeometries,
} from "../../src/formats/elements";
import type { ModelElement, ResolvedModel } from "../../src/formats/model";

const fullCube: ModelElement = {
  from: [0, 0, 0],
  to: [16, 16, 16],
  faces: {
    north: { texture: "#side" },
    up: { texture: "#top", uv: [0, 0, 16, 16], rotation: 90 },
  },
};

describe("defaultFaceUv", () => {
  it("derives the v1 fallback UV for a north face (full cube)", () => {
    // v1 north fallback: [16 - to.x, 16 - to.y, 16 - from.x, 16 - from.y]
    expect(defaultFaceUv("north", [0, 0, 0], [16, 16, 16])).toEqual([0, 0, 16, 16]);
  });
  it("derives the v1 fallback UV for an up face", () => {
    // v1 up fallback: [from.x, from.z, to.x, to.z]
    expect(defaultFaceUv("up", [2, 0, 4], [10, 16, 12])).toEqual([2, 4, 10, 12]);
  });
  it("derives the v1 fallback UV for a down face", () => {
    // v1 down fallback: [from.x, 16 - to.z, to.x, 16 - from.z]
    expect(defaultFaceUv("down", [2, 4, 6], [10, 12, 14])).toEqual([2, 2, 10, 10]);
  });
  it("derives the v1 fallback UV for a south face", () => {
    // v1 south fallback: [from.x, 16 - to.y, to.x, 16 - from.y]
    expect(defaultFaceUv("south", [2, 4, 6], [10, 12, 14])).toEqual([2, 4, 10, 12]);
  });
  it("derives the v1 fallback UV for a west face", () => {
    // v1 west fallback: [from.z, 16 - to.y, to.z, 16 - from.z]
    expect(defaultFaceUv("west", [2, 4, 6], [10, 12, 14])).toEqual([6, 4, 14, 10]);
  });
  it("derives the v1 fallback UV for an east face", () => {
    // v1 east fallback: [16 - to.z, 16 - to.y, 16 - from.z, 16 - from.y]
    expect(defaultFaceUv("east", [2, 4, 6], [10, 12, 14])).toEqual([2, 4, 10, 12]);
  });
});

describe("elementToGeometry", () => {
  it("computes size and center from from/to", () => {
    const g = elementToGeometry(fullCube);
    expect(g.size).toEqual([16, 16, 16]);
    expect(g.center).toEqual([8, 8, 8]);
  });
  it("uses explicit uv/rotation when present and falls back otherwise", () => {
    const g = elementToGeometry(fullCube);
    const up = g.faces.find((f) => f.dir === "up")!;
    expect(up.uv).toEqual([0, 0, 16, 16]);
    expect(up.rotation).toBe(90);
    expect(up.textureRef).toBe("top");
    const north = g.faces.find((f) => f.dir === "north")!;
    expect(north.uv).toEqual([0, 0, 16, 16]); // derived fallback
    expect(north.rotation).toBe(0);
    expect(north.textureRef).toBe("side");
  });
  it("only emits faces that are defined on the element", () => {
    const g = elementToGeometry(fullCube);
    expect(g.faces.map((f) => f.dir).sort()).toEqual(["north", "up"]);
  });
});

describe("elementsToGeometries", () => {
  it("maps every element of a resolved model", () => {
    const resolved: ResolvedModel = {
      textures: { side: "block/stone", top: "block/stone" },
      elements: [fullCube, { ...fullCube, from: [0, 0, 0], to: [8, 8, 8] }],
    };
    const out = elementsToGeometries(resolved);
    expect(out).toHaveLength(2);
    expect(out[1]!.size).toEqual([8, 8, 8]);
  });
});
