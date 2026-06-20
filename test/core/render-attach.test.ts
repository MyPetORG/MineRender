import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { Render } from "../../src/core/Render";
import type { RenderType } from "../../src/core/types";

// ---------------------------------------------------------------------------
// Test subclasses — expose protected members through typed accessors
// ---------------------------------------------------------------------------

class HostRender extends Render {
  protected renderType: RenderType = "combined";
  get theScene() {
    return this.scene;
  }
  get theCamera() {
    return this.camera;
  }
  get theRenderer() {
    return this.renderer;
  }
  /** Allow tests to inject a fake renderer without calling initScene(). */
  setRenderer(r: THREE.WebGLRenderer) {
    this.renderer = r;
  }
  setCamera(c: THREE.Camera) {
    this.camera = c;
  }
  get theElement() {
    return this.element;
  }
}

class ChildRender extends Render {
  protected renderType: RenderType = "skin";
  /** Expose attachTo so tests can call it. */
  attach(target: Render) {
    this.attachTo(target);
  }
  get theScene() {
    return this.scene;
  }
  get theCamera() {
    return this.camera;
  }
  get theRenderer() {
    return this.renderer;
  }
  get isAttached() {
    return this.attached;
  }
  get theElement() {
    return this.element;
  }
  /** Track whether initScene was called (for enhancement-B test). */
  initSceneCalled = false;
  protected override initScene() {
    this.initSceneCalled = true;
    super.initScene();
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Render.attachTo", () => {
  it("sets the attached flag to false by default", () => {
    const child = new ChildRender(undefined, undefined);
    expect(child.isAttached).toBe(false);
  });

  it("shares the target's scene and sets the attached flag", () => {
    const host = new HostRender(undefined, undefined);
    const child = new ChildRender(undefined, undefined);

    expect(child.theScene).not.toBe(host.theScene);

    child.attach(host);

    expect(child.isAttached).toBe(true);
    expect(child.theScene).toBe(host.theScene);
  });

  it("shares the target's camera", () => {
    const host = new HostRender(undefined, undefined);
    const cam = new THREE.PerspectiveCamera();
    host.setCamera(cam);

    const child = new ChildRender(undefined, undefined);
    child.attach(host);

    expect(child.theCamera).toBe(cam);
  });

  it("shares the target's renderer", () => {
    const host = new HostRender(undefined, undefined);
    // Use a fake renderer object — avoids WebGL context creation in jsdom.
    const fakeRenderer = { dispose: () => {} } as unknown as THREE.WebGLRenderer;
    host.setRenderer(fakeRenderer);

    const child = new ChildRender(undefined, undefined);
    child.attach(host);

    expect(child.theRenderer).toBe(fakeRenderer);
  });

  it("shares the target's host element", () => {
    // Provide explicit elements so we can assert the reference.
    const hostEl = document.createElement("div");
    const childEl = document.createElement("div");
    const host = new HostRender(undefined, undefined, hostEl);
    const child = new ChildRender(undefined, undefined, childEl);

    expect(child.theElement).toBe(childEl);
    child.attach(host);
    expect(child.theElement).toBe(hostEl);
  });

  it("initScene() returns early when attached (enhancement B)", () => {
    const host = new HostRender(undefined, undefined);
    const child = new ChildRender(undefined, undefined);

    child.attach(host);
    // initScene on a non-WebGL env would normally throw trying to create WebGLRenderer —
    // but with the attached guard it returns before doing anything.
    expect(() => child["initScene"]()).not.toThrow();
    // The override sets initSceneCalled = true BEFORE calling super.initScene().
    // That means super.initScene() ran but returned early — initSceneCalled is still true,
    // but the renderer should NOT have been set (no WebGL in jsdom).
    expect(child.theRenderer).toBeUndefined();
  });

  it("scene identity is shared — objects added to child appear in host scene", () => {
    const host = new HostRender(undefined, undefined);
    const child = new ChildRender(undefined, undefined);
    child.attach(host);

    const obj = new THREE.Object3D();
    child.theScene.add(obj);

    expect(host.theScene.children).toContain(obj);
  });
});
