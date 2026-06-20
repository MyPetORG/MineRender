import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { CombinedRender } from "../../../src/renderers/combined/CombinedRender";
import { Render } from "../../../src/core/Render";
import type { RenderType } from "../../../src/core/types";

// ---------------------------------------------------------------------------
// Test helpers — minimal child renders that expose scene + a way to drop objects in.
// ---------------------------------------------------------------------------

class FakeChild extends Render {
  constructor(private readonly t: RenderType) {
    super(undefined, undefined);
    // Override prototype field so addToScene() tags with the per-instance type.
    this.renderType = t;
  }
  protected renderType: RenderType = "skin";
  put(obj: THREE.Object3D) {
    this.addToScene(obj);
  }
  get theScene() {
    return this.scene;
  }
  get isAttached() {
    return this.attached;
  }
  get theRenderer() {
    return this.renderer;
  }
  get theCamera() {
    return this.camera;
  }
}

/**
 * TestCombined drives attachAll without booting WebGL (initScene needs a GL context).
 * Exposes scene for assertions.
 */
class TestCombined extends CombinedRender {
  attachOnly(renders: Render[]) {
    this.attachAll(renders);
  }
  get theScene() {
    return this.scene;
  }
}

/**
 * NoGLCombined stubs out initScene() so init() can run in jsdom without a real WebGL
 * context. It installs a fake camera + renderer so attachTo() copies valid references
 * into children. Exposes helpers to inspect the shared scene and renderer/camera.
 */
class NoGLCombined extends CombinedRender {
  protected override initScene(): void {
    // Skip real WebGL; install minimal stubs so downstream code has non-undefined refs.
    (this as unknown as { camera: THREE.Camera }).camera = new THREE.PerspectiveCamera();
    (this as unknown as { renderer: THREE.WebGLRenderer }).renderer = {
      domElement: {},
      render: () => {},
      dispose: () => {},
    } as unknown as THREE.WebGLRenderer;
  }
  get theScene() {
    return this.scene;
  }
  get theRenderer() {
    return this.renderer;
  }
  get theCamera() {
    return (this as unknown as { camera: THREE.Camera }).camera;
  }
  get ambientLightCount(): number {
    return this.scene.children.filter((c) => c instanceof THREE.AmbientLight).length;
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("CombinedRender", () => {
  it("makes every child share the combined render's single scene", () => {
    const combined = new TestCombined();
    const a = new FakeChild("skin");
    const b = new FakeChild("model");
    expect(a.theScene).not.toBe(combined.theScene);

    combined.attachOnly([a, b]);

    expect(a.theScene).toBe(combined.theScene);
    expect(b.theScene).toBe(combined.theScene);
    expect(a.theScene).toBe(b.theScene);
  });

  it("objects added by children land in the shared scene and keep their renderType", () => {
    const combined = new TestCombined();
    const a = new FakeChild("skin");
    combined.attachOnly([a]);

    const mesh = new THREE.Object3D();
    a.put(mesh);

    expect(combined.theScene.children).toContain(mesh);
    expect(mesh.userData.renderType).toBe("skin");
  });

  it("a second child with a different renderType tags its objects correctly", () => {
    const combined = new TestCombined();
    const a = new FakeChild("skin");
    const b = new FakeChild("model");
    combined.attachOnly([a, b]);

    const skinObj = new THREE.Object3D();
    const modelObj = new THREE.Object3D();
    a.put(skinObj);
    b.put(modelObj);

    expect(skinObj.userData.renderType).toBe("skin");
    expect(modelObj.userData.renderType).toBe("model");
    expect(combined.theScene.children).toContain(skinObj);
    expect(combined.theScene.children).toContain(modelObj);
  });

  it("sets attached=true on each child after attachAll", () => {
    const combined = new TestCombined();
    const a = new FakeChild("skin");
    const b = new FakeChild("model");
    expect(a.isAttached).toBe(false);
    expect(b.isAttached).toBe(false);

    combined.attachOnly([a, b]);

    expect(a.isAttached).toBe(true);
    expect(b.isAttached).toBe(true);
  });

  it("dispose guard: attached child dispose does NOT dispose the shared renderer", () => {
    const combined = new TestCombined();
    const a = new FakeChild("skin");
    combined.attachOnly([a]);

    // Inject a fake renderer into the combined (which the child now shares).
    let disposed = false;
    const fakeRenderer = {
      dispose: () => {
        disposed = true;
      },
      domElement: { remove: () => {} },
    } as unknown as THREE.WebGLRenderer;
    // Access protected via cast — test seam only.
    (combined as unknown as { renderer: THREE.WebGLRenderer }).renderer = fakeRenderer;
    // The child shares the same renderer reference via attachAll.
    (a as unknown as { renderer: THREE.WebGLRenderer }).renderer = fakeRenderer;

    // Disposing the attached child must NOT trigger renderer.dispose().
    a.dispose();
    expect(disposed).toBe(false);
  });

  it("init() adds exactly one ambient light to the shared scene", () => {
    // NoGLCombined stubs initScene() so init() runs in jsdom without a real WebGL context.
    // The assertion fails if CombinedRender.init() stops adding the light (non-tautological).
    const combined = new NoGLCombined();
    expect(combined.ambientLightCount).toBe(0); // nothing added yet
    combined.init([]);
    expect(combined.ambientLightCount).toBe(1);
  });

  it("init() shares renderer + camera references with each attached child (identity)", () => {
    // After init(), every child must hold the exact same renderer and camera objects as the
    // combined render — not copies, not equivalent values, the SAME reference.
    const combined = new NoGLCombined();
    const a = new FakeChild("skin");
    const b = new FakeChild("model");
    combined.init([a, b]);

    expect(a.theRenderer).toBe(combined.theRenderer);
    expect(b.theRenderer).toBe(combined.theRenderer);
    expect(a.theCamera).toBe(combined.theCamera);
    expect(b.theCamera).toBe(combined.theCamera);
  });

  it("render() before init() throws with a clear error message", () => {
    const combined = new CombinedRender();
    expect(() => combined.render()).toThrowError(
      "CombinedRender: call init(renders) before render()",
    );
  });
});
