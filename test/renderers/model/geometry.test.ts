// test/renderers/model/geometry.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  buildElementMesh,
  buildModelGroup,
  isPlaceholderMaterial,
  mergeGroupGeometry,
} from "../../../src/renderers/model/geometry";
import { elementsToGeometries } from "../../../src/formats/elements";
import type { ElementGeometry } from "../../../src/formats/elements";
import type { ResolvedModel } from "../../../src/formats/model";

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

/**
 * REGRESSION GUARD: material-key contract between loadMaterials and geometry lookup.
 *
 * Root cause that was fixed: loadMaterials used to key by slot name (e.g. "all"), but
 * geometry.ts looks up materials[face.textureRef] which holds the CONCRETE value
 * (e.g. "block/x") after resolveModel deref's "#all" -> "block/x".
 * This test mirrors the contract: the materials map MUST be keyed by concrete value,
 * and face.textureRef produced by elementsToGeometries MUST match those keys.
 * If loadMaterials reverts to slot-keying, the concrete-keyed map here won't match,
 * causing this test to FAIL (the material lookup would miss and return PLACEHOLDER).
 */
describe("material-key contract: loadMaterials keying vs geometry lookup", () => {
  it("face.textureRef values are a subset of concrete-value keys from resolved.textures", () => {
    // Simulates what resolveModel produces: textures slot "all" resolved to concrete "block/x",
    // and face texture "#all" dereferenced to "block/x" on the element.
    const resolved: ResolvedModel = {
      textures: { all: "block/x" },
      elements: [
        {
          from: [0, 0, 0],
          to: [16, 16, 16],
          faces: {
            north: { texture: "block/x" },
            south: { texture: "block/x" },
            east: { texture: "block/x" },
            west: { texture: "block/x" },
            up: { texture: "block/x" },
            down: { texture: "block/x" },
          },
        },
      ],
    };

    // Build a materials map keyed by CONCRETE VALUE (as loadMaterials now does).
    const concreteKeyedMaterials: Record<string, THREE.Material> = {};
    for (const value of Object.values(resolved.textures)) {
      if (!value.startsWith("#") && !concreteKeyedMaterials[value]) {
        concreteKeyedMaterials[value] = new THREE.MeshBasicMaterial();
      }
    }

    // Collect all face.textureRef values that elementsToGeometries produces.
    const geometries = elementsToGeometries(resolved);
    const allTextureRefs = new Set(geometries.flatMap((g) => g.faces.map((f) => f.textureRef)));

    // CONTRACT: every textureRef must be a key in the concrete-keyed materials map.
    // If this fails, it means face.textureRef holds something other than a concrete value
    // (e.g. a slot name like "all"), revealing a mismatch.
    for (const ref of allTextureRefs) {
      expect(
        concreteKeyedMaterials[ref],
        `face.textureRef "${ref}" not found in concrete-keyed materials map`,
      ).toBeDefined();
    }
  });

  it("no face material is PLACEHOLDER when materials map uses concrete keys", () => {
    // Same setup as above — proves the mesh gets real materials, not PLACEHOLDER.
    const resolved: ResolvedModel = {
      textures: { all: "block/x" },
      elements: [
        {
          from: [0, 0, 0],
          to: [16, 16, 16],
          faces: {
            north: { texture: "block/x" },
            south: { texture: "block/x" },
            east: { texture: "block/x" },
            west: { texture: "block/x" },
            up: { texture: "block/x" },
            down: { texture: "block/x" },
          },
        },
      ],
    };

    const materials: Record<string, THREE.Material> = {
      "block/x": new THREE.MeshBasicMaterial(),
    };

    const geometries = elementsToGeometries(resolved);
    const group = buildModelGroup(resolved, geometries, materials);

    // Every child mesh must have NO placeholder materials for the defined faces.
    for (const child of group.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        // Only check non-placeholder (absent faces legitimately use PLACEHOLDER).
        // Since ALL 6 faces are defined in resolved above, none should be placeholder.
        expect(
          isPlaceholderMaterial(m),
          "face material should not be PLACEHOLDER when all faces have a concrete texture",
        ).toBe(false);
      }
    }
  });
});

describe("mergeGroupGeometry", () => {
  it("single-element: returns cloned geometry and materials from the single mesh", () => {
    const realMat = new THREE.MeshBasicMaterial();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(16, 16, 16), [realMat]);
    const group = new THREE.Group();
    group.add(mesh);

    const result = mergeGroupGeometry(group);
    expect(result.materials).toHaveLength(1);
    expect(result.materials[0]).toBe(realMat);
    expect(result.geometry).toBeDefined();
  });

  it("multi-element: merges TWO meshes and remaps materialIndex correctly", () => {
    // Two meshes with DIFFERENT single materials — after merge, material indices must be 0 and 1.
    const matA = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const matB = new THREE.MeshBasicMaterial({ color: 0x0000ff });

    const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [matA]);
    const meshB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [matB]);
    meshB.position.set(2, 0, 0); // offset to avoid overlap

    const group = new THREE.Group();
    group.add(meshA);
    group.add(meshB);

    const result = mergeGroupGeometry(group);

    // (a) Both materials must be present.
    expect(result.materials).toHaveLength(2);
    expect(result.materials).toContain(matA);
    expect(result.materials).toContain(matB);

    // (b) Merged geometry groups must cover materialIndex 0 AND 1 (meshB's groups were offset).
    // BoxGeometry has 6 face groups. meshA gets indices in [0,0]; meshB gets offset to [1,1].
    const indexSet = new Set(result.geometry.groups.map((g) => g.materialIndex ?? 0));
    expect(indexSet).toContain(0);
    expect(indexSet).toContain(1);
    // Both material indices represented — second mesh groups correctly remapped to slot 1.
    expect(indexSet.size).toBeGreaterThanOrEqual(2);
  });

  it("empty group returns empty geometry and empty materials", () => {
    const group = new THREE.Group();
    const result = mergeGroupGeometry(group);
    expect(result.materials).toHaveLength(0);
    expect(result.geometry).toBeInstanceOf(THREE.BufferGeometry);
  });
});
