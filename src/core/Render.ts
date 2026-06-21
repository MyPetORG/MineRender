import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { PLYExporter } from "three/addons/exporters/PLYExporter.js";
import type { DeepPartial, RenderOptions, RenderType } from "./types";
import { DEFAULT_OPTIONS, mergeOptions } from "./options";
import { applyControlsOptions } from "./controls";

export abstract class Render {
  readonly options: RenderOptions;
  readonly element: HTMLElement;
  protected abstract renderType: RenderType;

  protected scene: THREE.Scene = new THREE.Scene();
  protected camera!: THREE.Camera;
  protected renderer?: THREE.WebGLRenderer;
  protected controls?: OrbitControls;

  /** True once attachTo() has pointed this render at another render's scene/camera/renderer. */
  protected attached = false;

  private running = false;
  private frameHandle = 0;

  constructor(
    options: DeepPartial<RenderOptions> | undefined,
    defaults: DeepPartial<RenderOptions> | undefined,
    element?: HTMLElement,
  ) {
    this.options = mergeOptions<RenderOptions>(DEFAULT_OPTIONS, defaults, options);
    this.element =
      element ??
      (typeof document !== "undefined" ? document.body : (undefined as unknown as HTMLElement));
  }

  /**
   * Share another render's scene, camera, renderer, and host element with this render so
   * multiple renders draw into one canvas (used by CombinedRender). Must be called before
   * render(). Replaces v1's window-global workaround with a typed, protected primitive.
   */
  protected attachTo(target: Render): void {
    this.scene = target.scene;
    this.camera = target.camera;
    this.renderer = target.renderer;
    // element is readonly — use a narrow cast to share the host element without going public.
    (this as { element: HTMLElement }).element = target.element;
    this.attached = true;
  }

  /** Builds camera + WebGL renderer and attaches the canvas. Call before start(). */
  protected initScene(): void {
    // When attached, scene/camera/renderer already come from the host — skip own GL setup.
    if (this.attached) return;
    const { camera, canvas } = this.options;
    const width = canvas.width ?? this.element.clientWidth ?? 100;
    const height = canvas.height ?? this.element.clientHeight ?? 100;
    this.camera =
      camera.type === "orthographic"
        ? new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 1000)
        : new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    this.camera.position.set(camera.x, camera.y, camera.z);
    this.camera.lookAt(new THREE.Vector3(...camera.target));

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height);
    this.element.appendChild(this.renderer.domElement);

    if (this.options.showAxes) this.scene.add(new THREE.AxesHelper(16));
    if (this.options.showGrid) this.scene.add(new THREE.GridHelper(32, 32));

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...camera.target);
    applyControlsOptions(this.controls, this.options.controls);
  }

  protected addToScene(obj: THREE.Object3D): void {
    obj.userData.renderType = this.renderType;
    this.scene.add(obj);
  }

  clearScene(onlySelfType = false): void {
    for (const child of [...this.scene.children]) {
      if (!onlySelfType || child.userData.renderType === this.renderType) {
        this.scene.remove(child);
      }
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.frameHandle = requestAnimationFrame(loop);
      this.controls?.update();
      if (this.renderer) this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  stop(): void {
    this.running = false;
    if (this.frameHandle) cancelAnimationFrame(this.frameHandle);
  }

  toImage(trim = false, mime = "image/png"): string {
    if (!this.renderer) return "";
    if (!trim) return this.renderer.domElement.toDataURL(mime);
    return this.renderer.domElement.toDataURL(mime); // trim implemented in a later renderer task
  }

  /** Export the scene as a Wavefront OBJ string. */
  toObj(): string {
    return new OBJExporter().parse(this.scene);
  }

  /**
   * Export the scene as glTF. Resolves to an ArrayBuffer when `options.binary` is true (.glb),
   * otherwise to the glTF JSON object (.gltf).
   */
  toGLTF(options: Record<string, unknown> = {}): Promise<ArrayBuffer | object> {
    return new GLTFExporter().parseAsync(this.scene, options) as Promise<ArrayBuffer | object>;
  }

  /** Export the scene as PLY. Returns an ASCII string, or an ArrayBuffer when `options.binary`. */
  toPLY(options: Record<string, unknown> = {}): string | ArrayBuffer | null {
    // PLYExporter fires its onDone callback async (rAF) but also RETURNS the data synchronously.
    const result = new PLYExporter().parse(this.scene, () => undefined, options as never);
    return (result ?? null) as string | ArrayBuffer | null;
  }

  dispose(): void {
    this.stop();
    this.controls?.dispose();
    // An attached child shares the host's renderer — do NOT dispose or remove it here
    // (that would kill the shared renderer for all siblings). The host (CombinedRender)
    // disposes the renderer once in its own dispose(), where attached=false.
    if (!this.attached) {
      this.renderer?.dispose();
      this.renderer?.domElement.remove();
    }
  }
}
