// test/renderers/model/modelRender.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { ModelRender, normalizeInput, liquidModel } from "../../../src/renderers/model/ModelRender";

/** Subclass that exposes protected scene for white-box assertions. */
class TestableModelRender extends ModelRender {
  get sceneChildren(): THREE.Object3D[] {
    return (this as unknown as { scene: THREE.Scene }).scene.children;
  }
  /** Directly inject a tagged child to simulate what addToScene() produces. */
  injectModelChild(): THREE.Object3D {
    const obj = new THREE.Object3D();
    obj.userData.renderType = "model";
    (this as unknown as { scene: THREE.Scene }).scene.add(obj);
    return obj;
  }
  /** Directly inject an untagged child (e.g. ambient light). */
  injectUntaggedChild(): THREE.Object3D {
    const obj = new THREE.Object3D();
    (this as unknown as { scene: THREE.Scene }).scene.add(obj);
    return obj;
  }
  /** Expose the private disposeModelMeshes() for unit testing. */
  callDisposeModelMeshes(): void {
    (this as unknown as { disposeModelMeshes(): void }).disposeModelMeshes();
  }
}

describe("normalizeInput", () => {
  it("wraps a bare string and parses block/ prefix", () => {
    expect(normalizeInput("block/stone")).toEqual({ model: "stone", type: "block" });
    expect(normalizeInput("item/diamond")).toEqual({ model: "diamond", type: "item" });
  });
  it("passes object inputs through, defaulting type to block", () => {
    expect(normalizeInput({ model: "stone" })).toEqual({ model: "stone", type: "block" });
    expect(normalizeInput({ model: "stone", offset: [16, 0, 0] }).offset).toEqual([16, 0, 0]);
  });
});

describe("liquidModel", () => {
  it("synthesises a tinted animated cube for water", () => {
    const m = liquidModel("block/water")!;
    expect(m).not.toBeNull();
    expect(m.elements).toHaveLength(1);
    expect(m.elements[0]!.faces.up!.texture).toBe("block/water_still");
    expect(m.elements[0]!.faces.up!.tintindex).toBe(0); // water takes a biome tint
  });
  it("synthesises an untinted lava cube", () => {
    const m = liquidModel("minecraft:block/lava")!;
    expect(m.elements[0]!.faces.north!.texture).toBe("block/lava_still");
    expect(m.elements[0]!.faces.north!.tintindex).toBeUndefined();
  });
  it("returns null for non-liquids", () => {
    expect(liquidModel("block/stone")).toBeNull();
    expect(liquidModel("block/oak_stairs")).toBeNull();
  });
});

describe("ModelRender options", () => {
  it("defaults useWorker on and merges model camera defaults", () => {
    const r = new ModelRender();
    expect(r.options.camera.type).toBe("perspective");
    expect(r.useWorker).toBe(true);
  });
  it("allows disabling the worker", () => {
    const r = new ModelRender({ useWorker: false });
    expect(r.useWorker).toBe(false);
  });
});

describe("ModelRender.disposeModelMeshes", () => {
  it("removes tagged model children and leaves untagged children intact", () => {
    const r = new TestableModelRender();
    const light = r.injectUntaggedChild(); // simulates AmbientLight (no renderType)
    const mesh1 = r.injectModelChild();
    const mesh2 = r.injectModelChild();
    expect(r.sceneChildren).toContain(light);
    expect(r.sceneChildren).toContain(mesh1);
    expect(r.sceneChildren).toContain(mesh2);

    r.callDisposeModelMeshes();

    // Model-tagged children removed; untagged (light) preserved.
    expect(r.sceneChildren).not.toContain(mesh1);
    expect(r.sceneChildren).not.toContain(mesh2);
    expect(r.sceneChildren).toContain(light);
  });

  it("calling disposeModelMeshes twice does not throw (idempotent)", () => {
    const r = new TestableModelRender();
    r.injectModelChild();
    expect(() => {
      r.callDisposeModelMeshes();
      r.callDisposeModelMeshes();
    }).not.toThrow();
    expect(r.sceneChildren.filter((c) => c.userData.renderType === "model")).toHaveLength(0);
  });

  it("disposeModelMeshes clears the instance cache", () => {
    const r = new TestableModelRender();
    // Populate the instance cache with a dummy InstancedMesh.
    const geo = new THREE.BufferGeometry();
    const mat = new THREE.MeshBasicMaterial();
    const instanced = new THREE.InstancedMesh(geo, mat, 1);
    instanced.userData.renderType = "model";
    (r as unknown as { scene: THREE.Scene }).scene.add(instanced);
    (r as unknown as { instances: { set(k: string, m: THREE.InstancedMesh): void; has(k: string): boolean } }).instances.set("test__default", instanced);

    r.callDisposeModelMeshes();

    const cache = (r as unknown as { instances: { has(k: string): boolean } }).instances;
    expect(cache.has("test__default")).toBe(false);
    expect(r.sceneChildren.filter((c) => c.userData.renderType === "model")).toHaveLength(0);
  });
});
