// test/renderers/model/instanceCache.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { modelCacheKey, buildInstancedMesh, ModelInstanceCache } from "../../../src/renderers/model/instanceCache";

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
