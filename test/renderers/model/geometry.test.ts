// test/renderers/model/geometry.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { buildElementMesh, buildModelGroup } from "../../../src/renderers/model/geometry";
import type { ElementGeometry } from "../../../src/formats/elements";

const geo: ElementGeometry = {
  from: [0, 0, 0],
  to: [16, 16, 16],
  size: [16, 16, 16],
  center: [8, 8, 8],
  faces: [
    { dir: "up", textureRef: "all", uv: [0, 0, 16, 16], rotation: 0 },
    { dir: "north", textureRef: "all", uv: [0, 0, 16, 16], rotation: 0 },
  ],
};

function mat(): Record<string, THREE.Material> {
  return { all: new THREE.MeshBasicMaterial() };
}

describe("buildElementMesh", () => {
  it("creates a box mesh sized from the element", () => {
    const mesh = buildElementMesh(geo, mat());
    const params = (mesh.geometry as THREE.BoxGeometry).parameters;
    expect([params.width, params.height, params.depth]).toEqual([16, 16, 16]);
    expect(Array.isArray(mesh.material)).toBe(true);
    expect((mesh.material as THREE.Material[]).length).toBe(6);
  });
  it("positions the mesh at the element center", () => {
    const mesh = buildElementMesh(geo, mat());
    expect([mesh.position.x, mesh.position.y, mesh.position.z]).toEqual([8, 8, 8]);
  });
});

describe("buildModelGroup", () => {
  it("centers the model on the origin via -8 translate", () => {
    const group = buildModelGroup(
      { textures: { all: "block/stone" }, elements: [] },
      [geo],
      mat(),
    );
    expect(group.children).toHaveLength(1);
    // Group is shifted by (-8,-8,-8); element center (8,8,8) -> world origin.
    expect([group.position.x, group.position.y, group.position.z]).toEqual([-8, -8, -8]);
  });
});
