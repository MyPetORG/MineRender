// test/renderers/model/geometry.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  buildElementMesh,
  buildModelGroup,
  isPlaceholderMaterial,
} from "../../../src/renderers/model/geometry";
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

describe("applyFaceUv — UV values", () => {
  it("writes exact UV corners for a known face (up, uv [0,0,8,8])", () => {
    // "up" is index 2 in FACE_ORDER (east,west,up,down,south,north), so base = 8.
    // scaleUv({x:0,y:0,w:8,h:8}, 16, 16) = [0, 0, 0.5, 0.5] => u0=0, v0=0, u1=0.5, v1=0.5
    // Corner formula (with 1-v Y-flip):
    //   base+0: (u0, 1-v0) = (0.0, 1.0)  TL
    //   base+1: (u1, 1-v0) = (0.5, 1.0)  TR
    //   base+2: (u0, 1-v1) = (0.0, 0.5)  BL
    //   base+3: (u1, 1-v1) = (0.5, 0.5)  BR
    const singleFaceGeo: ElementGeometry = {
      from: [0, 0, 0],
      to: [16, 16, 16],
      size: [16, 16, 16],
      center: [8, 8, 8],
      faces: [{ dir: "up", textureRef: "tex", uv: [0, 0, 8, 8], rotation: 0 }],
    };
    const mesh = buildElementMesh(singleFaceGeo, { tex: new THREE.MeshBasicMaterial() });
    const uvAttr = mesh.geometry.getAttribute("uv") as THREE.BufferAttribute;
    const base = 2 * 4; // faceIndex 2 ("up") * 4 vertices
    expect(uvAttr.getX(base + 0)).toBeCloseTo(0.0);
    expect(uvAttr.getY(base + 0)).toBeCloseTo(1.0);
    expect(uvAttr.getX(base + 1)).toBeCloseTo(0.5);
    expect(uvAttr.getY(base + 1)).toBeCloseTo(1.0);
    expect(uvAttr.getX(base + 2)).toBeCloseTo(0.0);
    expect(uvAttr.getY(base + 2)).toBeCloseTo(0.5);
    expect(uvAttr.getX(base + 3)).toBeCloseTo(0.5);
    expect(uvAttr.getY(base + 3)).toBeCloseTo(0.5);
  });

  it("zero-fills UV slots for absent faces", () => {
    // "east" is index 0, base = 0. It is absent from singleFaceGeo above.
    const singleFaceGeo: ElementGeometry = {
      from: [0, 0, 0],
      to: [16, 16, 16],
      size: [16, 16, 16],
      center: [8, 8, 8],
      faces: [{ dir: "up", textureRef: "tex", uv: [0, 0, 8, 8], rotation: 0 }],
    };
    const mesh = buildElementMesh(singleFaceGeo, { tex: new THREE.MeshBasicMaterial() });
    const uvAttr = mesh.geometry.getAttribute("uv") as THREE.BufferAttribute;
    const base = 0 * 4; // faceIndex 0 ("east") — absent
    for (let i = 0; i < 4; i++) {
      expect(uvAttr.getX(base + i)).toBeCloseTo(0);
      expect(uvAttr.getY(base + i)).toBeCloseTo(0);
    }
  });
});

describe("isPlaceholderMaterial", () => {
  it("returns true for PLACEHOLDER and false for a real material at a present face slot", () => {
    const geoWithOneFace: ElementGeometry = {
      from: [0, 0, 0],
      to: [16, 16, 16],
      size: [16, 16, 16],
      center: [8, 8, 8],
      faces: [{ dir: "up", textureRef: "tex", uv: [0, 0, 16, 16], rotation: 0 }],
    };
    const realMat = new THREE.MeshBasicMaterial();
    const mesh = buildElementMesh(geoWithOneFace, { tex: realMat });
    const mats = mesh.material as THREE.Material[];
    // "up" is slot index 2 — should be the real material
    expect(isPlaceholderMaterial(mats[2]!)).toBe(false);
    expect(mats[2]).toBe(realMat);
    // "east" (slot 0) is absent — should be PLACEHOLDER
    expect(isPlaceholderMaterial(mats[0]!)).toBe(true);
  });
});
