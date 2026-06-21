// test/renderers/skin/SkinRender.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { SkinRender, type SkinRenderOptions } from "../../../src/renderers/skin";
import type { RenderType } from "../../../src/core/types";

class ProbeSkin extends SkinRender {
  get type(): RenderType {
    return (this as unknown as { renderType: RenderType }).renderType;
  }
  /** Expose scene so tests can inspect / seed children without calling render(). */
  get testScene(): THREE.Scene {
    return (this as unknown as { scene: THREE.Scene }).scene;
  }
  /** Expose disposeSkinMeshes for unit-testing without triggering WebGL. */
  runDisposeSkinMeshes(): void {
    (this as unknown as { disposeSkinMeshes(): void }).disposeSkinMeshes();
  }
}

describe("SkinRender", () => {
  it("declares the skin renderType and merges skin camera defaults", () => {
    const opts: SkinRenderOptions = { camera: { x: 10 } as never };
    const r = new ProbeSkin(opts);
    expect(r.type).toBe("skin");
    expect(r.options.camera.x).toBe(10);
    // skin default camera target is [0, 0, 0]
    expect(r.options.camera.target).toEqual([0, 0, 0]);
  });

  it("disposeSkinMeshes removes only skin-tagged children from the scene", () => {
    const r = new ProbeSkin();

    // Seed the scene with one skin-tagged mesh and one untagged mesh.
    const skinMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    skinMesh.userData.renderType = "skin" satisfies RenderType;

    const otherMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    otherMesh.userData.renderType = "entity";

    r.testScene.add(skinMesh);
    r.testScene.add(otherMesh);
    expect(r.testScene.children).toHaveLength(2);

    r.runDisposeSkinMeshes();

    // Only the skin-tagged mesh should have been removed.
    expect(r.testScene.children).toHaveLength(1);
    expect(r.testScene.children[0]!.userData.renderType).toBe("entity");
  });

  it("disposeSkinMeshes is idempotent — calling twice leaves scene unchanged", () => {
    const r = new ProbeSkin();

    const skinMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    skinMesh.userData.renderType = "skin" satisfies RenderType;
    r.testScene.add(skinMesh);

    r.runDisposeSkinMeshes();
    r.runDisposeSkinMeshes(); // second call must not throw

    expect(r.testScene.children).toHaveLength(0);
  });

  it("toggleSkinPart shows/hides a named part and is a no-op for unknown names", () => {
    const r = new ProbeSkin();
    const head = new THREE.Mesh();
    head.name = "head";
    r.testScene.add(head);

    r.toggleSkinPart("head", false);
    expect(head.visible).toBe(false);
    r.toggleSkinPart("head", true);
    expect(head.visible).toBe(true);

    expect(() => r.toggleSkinPart("cape", false)).not.toThrow(); // not present → no-op
  });
});
