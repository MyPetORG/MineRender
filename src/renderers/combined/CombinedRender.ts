import * as THREE from "three";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType } from "../../core/types";
import type { DeepPartial } from "../../core/types";

export interface CombinedRenderOptions extends DeepPartial<RenderOptions> {}

/**
 * Combines multiple render instances into a single shared scene/camera/canvas, so e.g.
 * a player skin and a block can be drawn together in one Three.js scene.
 *
 * Replaces v1 CombinedRender, minus the window/global workaround — proper ESM imports
 * make it unnecessary. The IIFE/CDN global namespace is the single, explicit place globals
 * are exposed (Task 4).
 *
 * **Composition model:**
 *   1. `new CombinedRender(options?, element?)` — construct.
 *   2. `init(renders)` — builds this render's scene/camera (via initScene()), adds a shared
 *      ambient light, then attaches each child render so they all share the one scene/camera.
 *   3. `render()` — starts the shared rAF loop (single loop for the whole scene).
 *
 * **Note on GuiRender:** GuiRender uses an orthogonal camera position and FOV that conflict
 * with 3D renderers; placing it inside a CombinedRender is not a sensible use case and will
 * produce unexpected framing.
 *
 * **Supported children:** SkinRender, ModelRender, EntityRender.
 */
export class CombinedRender extends Render {
  protected renderType: RenderType = "combined";
  private children: Render[] = [];

  constructor(options: CombinedRenderOptions = {}, element?: HTMLElement) {
    super(options, {}, element);
  }

  /**
   * Build this render's scene/camera and attach every child render to it.
   * Adds a single AmbientLight to the shared scene (children skip their own lights).
   * Must be called before render().
   *
   * Ordering invariant: initScene() runs first so scene/camera/renderer exist on `this`
   * before attachAll() copies them into each child via attachTo().
   */
  init(renders: Render[]): void {
    this.initScene();
    // One shared ambient light for the entire combined scene.
    this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    this.attachAll(renders);
  }

  /**
   * Attach each child render to this render's scene, camera, and renderer.
   * Protected so TestCombined (in unit tests) can call it without booting WebGL.
   */
  protected attachAll(renders: Render[]): void {
    this.children = renders;
    for (const child of renders) {
      this.attachChild(child);
    }
  }

  /**
   * Reach into a child render via the protected attachTo primitive.
   *
   * `attachTo` is protected on Render; CombinedRender extends Render, so it can call
   * `this.attachTo(target)` — but NOT `someOtherInstance.attachTo(target)`. A single,
   * narrowly-typed structural cast exposes the method on the child instance. This is the
   * ONE place in the codebase that crosses the protected boundary, kept to one line and
   * one method. If a future refactor prefers it, attachTo could be promoted to public on
   * Render and this cast removed.
   */
  private attachChild(child: Render): void {
    (child as unknown as { attachTo(t: Render): void }).attachTo(this);
  }

  /**
   * Start the shared render loop. Call after init().
   * Children skip their own start() when attached; one loop drives everything.
   * Throws if called before init() (renderer is undefined until initScene() runs).
   */
  render(): void {
    if (!this.renderer) throw new Error("CombinedRender: call init(renders) before render()");
    this.start();
    this.dispatchRenderEvent({ renders: this.children });
  }

  override dispose(): void {
    for (const child of this.children) child.dispose();
    this.children = [];
    // CombinedRender itself is NOT attached, so super.dispose() will dispose and remove
    // the shared renderer/canvas exactly once.
    super.dispose();
  }
}
