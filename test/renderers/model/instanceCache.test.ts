// test/renderers/model/instanceCache.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { modelCacheKey, buildInstancedMesh, ModelInstanceCache, placementMatrix } from "../../../src/renderers/model/instanceCache";

describe("modelCacheKey", () => {
  it("keys by model + variant", () => {
    expect(modelCacheKey("stone")).toBe("stone__default");
    expect(modelCacheKey("oak_log", "axis=y")).toBe("oak_log__axis=y");
  });
});

describe("buildInstancedMesh", () => {
  it("creates an InstancedMesh with one instance per placement", () => {
    const geo = new THREE.BoxGeometry(16, 16, 16);
    const mat = new THREE.MeshBasicMaterial();
    const mesh = buildInstancedMesh(geo, mat, [
      { position: [0, 0, 0] },
      { position: [16, 0, 0] },
    ]);
    expect(mesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(mesh.count).toBe(2);
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(1, m);
    const pos = new THREE.Vector3().setFromMatrixPosition(m);
    expect([pos.x, pos.y, pos.z]).toEqual([16, 0, 0]);
  });
});

describe("placementMatrix", () => {
  it("composes position + scale, and supports hide (scale 0) / restore round-trip", () => {
    const placement = { position: [16, 8, 32] as [number, number, number], scale: [2, 2, 2] as [number, number, number] };
    const m = placementMatrix(placement);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    m.decompose(pos, new THREE.Quaternion(), scl);
    expect([pos.x, pos.y, pos.z]).toEqual([16, 8, 32]);
    expect([scl.x, scl.y, scl.z]).toEqual([2, 2, 2]);

    // hiding an instance collapses it to zero scale; restoring recomposes the original transform.
    const mesh = buildInstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), [placement]);
    mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    const hidden = new THREE.Matrix4();
    mesh.getMatrixAt(0, hidden);
    hidden.decompose(pos, new THREE.Quaternion(), scl);
    expect(scl.x).toBe(0);

    mesh.setMatrixAt(0, placementMatrix(placement));
    const restored = new THREE.Matrix4();
    mesh.getMatrixAt(0, restored);
    expect(new THREE.Vector3().setFromMatrixPosition(restored).x).toBe(16);
  });
});

describe("ModelInstanceCache", () => {
  it("stores and retrieves meshes by key", () => {
    const cache = new ModelInstanceCache();
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
    expect(cache.has("stone__default")).toBe(false);
    cache.set("stone__default", mesh);
    expect(cache.get("stone__default")).toBe(mesh);
    cache.clear();
    expect(cache.has("stone__default")).toBe(false);
  });
});
