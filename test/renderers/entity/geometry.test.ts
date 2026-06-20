// test/renderers/entity/geometry.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  ENTITY_FACE_ORDER,
  buildEntityCube,
  buildEntityModel,
} from "../../../src/renderers/entity/geometry";
import type { EntityCube, ResolvedEntityModel } from "../../../src/formats/entity";

const cube: EntityCube = {
  origin: [-4, 18, -8],
  size: [8, 8, 8],
  uv: {
    left: [0, 8, 8, 16],
    right: [16, 8, 24, 16],
    top: [8, 0, 16, 8],
    bottom: [16, 0, 24, 8],
    front: [8, 8, 16, 16],
    back: [24, 8, 32, 16],
  },
};

describe("ENTITY_FACE_ORDER", () => {
  it("matches the v1 FACE_ORDER exactly", () => {
    expect(ENTITY_FACE_ORDER).toEqual(["left", "right", "top", "bottom", "front", "back"]);
  });
});

describe("buildEntityCube", () => {
  it("creates a named box mesh with a populated uv attribute", () => {
    const mesh = buildEntityCube(cube, "head_0", 64, 32, false, 1);
    expect(mesh.name).toBe("head_0");
    const uv = (mesh.geometry as THREE.BoxGeometry).getAttribute("uv");
    expect(uv).toBeTruthy();
    // 24 uv pairs (6 faces * 4 verts) for a BoxGeometry.
    expect(uv.count).toBe(24);
    // Every uv coordinate is normalized into 0..1.
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
  });

  it("uv attribute has non-degenerate values (not all-zero) for defined faces", () => {
    const mesh = buildEntityCube(cube, "head_0", 64, 32, false, 1);
    const uv = (mesh.geometry as THREE.BoxGeometry).getAttribute("uv") as THREE.BufferAttribute;
    // Check that there is spread in the uv values - not all zero.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i);
      const y = uv.getY(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    // UVs must span at least some non-trivial range (not all the same value).
    expect(maxX - minX).toBeGreaterThan(0);
    expect(maxY - minY).toBeGreaterThan(0);
  });
});

describe("buildEntityModel", () => {
  it("creates one group object per model group containing one container per cube", () => {
    const model: ResolvedEntityModel = {
      groups: [
        { name: "head", pivot: [0, 18, -4], cubes: [cube] },
        { name: "body", cubes: [cube, cube] },
      ],
    };
    const root = buildEntityModel(model, 64, 32, 1);
    expect(root.children).toHaveLength(2);
    const head = root.children.find((c) => c.name === "head")!;
    const body = root.children.find((c) => c.name === "body")!;
    expect(head.children).toHaveLength(1); // one cube container
    expect(body.children).toHaveLength(2); // two cube containers
  });

  it("handles a group with no pivot without throwing", () => {
    const model: ResolvedEntityModel = {
      groups: [{ name: "body", cubes: [cube] }],
    };
    expect(() => buildEntityModel(model, 64, 32, 1)).not.toThrow();
  });

  it("handles a malformed cube missing uv defensively", () => {
    const malformed = {
      origin: [0, 0, 0] as [number, number, number],
      size: [4, 4, 4] as [number, number, number],
      // uv intentionally omitted to simulate malformed data
      uv: undefined as unknown as EntityCube["uv"],
    };
    const model: ResolvedEntityModel = {
      groups: [{ name: "body", cubes: [malformed] }],
    };
    expect(() => buildEntityModel(model, 64, 32, 1)).not.toThrow();
  });
});
