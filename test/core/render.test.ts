import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { Render } from "../../src/core/Render";
import type { RenderType } from "../../src/core/types";

class TestRender extends Render {
  protected renderType: RenderType = "skin";
  exposeAdd(obj: THREE.Object3D) { this.addToScene(obj); }
  exposeAddForeign(obj: THREE.Object3D, type: RenderType) {
    obj.userData.renderType = type;
    this.scene.add(obj);
  }
  exposeDispatch(detail?: Record<string, unknown>) { this.dispatchRenderEvent(detail); }
  get sceneChildren() { return this.scene.children; }
}

describe("Render base", () => {
  it("merges defaults with user options", () => {
    const r = new TestRender({ camera: { x: 5 } }, { showAxes: true });
    expect(r.options.camera.x).toBe(5);
    expect(r.options.showAxes).toBe(true);
    expect(r.options.controls.zoom).toBe(true);
    expect(r.options.ssaa).toBe(false); // SSAA is opt-in (MSAA is on by default)
    expect(new TestRender({ ssaa: true }, undefined).options.ssaa).toBe(true);
    expect(r.options.shadows).toBe(false); // shadows opt-in
    expect(new TestRender({ shadows: true }, undefined).options.shadows).toBe(true);
  });

  it("tags added objects with the renderType", () => {
    const r = new TestRender(undefined, undefined);
    const mesh = new THREE.Object3D();
    r.exposeAdd(mesh);
    expect(mesh.userData.renderType).toBe("skin");
    expect(r.sceneChildren).toContain(mesh);
  });

  it("clearScene() removes all children", () => {
    const r = new TestRender(undefined, undefined);
    r.exposeAdd(new THREE.Object3D());
    r.exposeAdd(new THREE.Object3D());
    expect(r.sceneChildren.length).toBe(2);
    r.clearScene();
    expect(r.sceneChildren.length).toBe(0);
  });

  it("clearScene(true) removes only children matching this renderer's renderType", () => {
    const r = new TestRender(undefined, undefined);
    const own = new THREE.Object3D();
    const foreign = new THREE.Object3D();
    r.exposeAdd(own);                        // tagged as "skin"
    r.exposeAddForeign(foreign, "model");    // tagged as "model"
    expect(r.sceneChildren.length).toBe(2);
    r.clearScene(true);
    expect(r.sceneChildren.length).toBe(1);
    expect(r.sceneChildren).not.toContain(own);
    expect(r.sceneChildren).toContain(foreign);
  });

  it("dispose() does not throw when initScene was never called", () => {
    const r = new TestRender(undefined, undefined);
    expect(() => r.dispose()).not.toThrow();
  });

  it("dispatchRenderEvent fires a bubbling `${renderType}Render` event with detail", () => {
    const el = document.createElement("div");
    const r = new TestRender(undefined, undefined, el);
    let received: CustomEvent | undefined;
    el.addEventListener("skinRender", (e) => (received = e as CustomEvent));
    r.exposeDispatch({ foo: 42 });
    expect(received).toBeDefined();
    expect(received!.type).toBe("skinRender"); // TestRender.renderType === "skin"
    expect(received!.bubbles).toBe(true);
    expect(received!.detail.render).toBe(r); // detail always carries the instance
    expect(received!.detail.foo).toBe(42); // ...plus per-renderer extras
  });
});
