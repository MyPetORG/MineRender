import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { PLYExporter } from "three/addons/exporters/PLYExporter.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { SSAARenderPass } from "three/addons/postprocessing/SSAARenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import Stats from "three/addons/libs/stats.module.js";
import type { DeepPartial, RenderOptions, RenderType } from "./types";
import { DEFAULT_OPTIONS, mergeOptions } from "./options";
import { applyControlsOptions } from "./controls";

/**
 * Build a soft radial-gradient ground texture (opaque-ish centre fading to transparent at the
 * rim). It backs the shadow's ground plane so the shadow reads even on a dark canvas — a bare
 * transparent ShadowMaterial only darkens its backdrop, so against black it's invisible; the
 * faint floor gives it something to darken. Unlit (MeshBasicMaterial), so no lighting balance to
 * tune. Returns null when there's no DOM (SSR).
 */
function makeShadowFloorTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 256;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(188,188,188,0.5)");
  g.addColorStop(0.55, "rgba(188,188,188,0.42)");
  g.addColorStop(1, "rgba(188,188,188,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(cv);
}

export abstract class Render {
  readonly options: RenderOptions;
  readonly element: HTMLElement;
  protected abstract renderType: RenderType;

  protected scene: THREE.Scene = new THREE.Scene();
  protected camera!: THREE.Camera;
  protected renderer?: THREE.WebGLRenderer;
  protected controls?: OrbitControls;
  /** Post-processing composer for SSAA; present only when options.ssaa is enabled. */
  private composer?: EffectComposer;
  /** Shadow infra (present only when options.shadows is enabled). */
  private shadowLight?: THREE.DirectionalLight;
  private shadowGround?: THREE.Mesh;
  private shadowFloor?: THREE.Mesh;
  private shadowsConfigured = false;

  /** True once attachTo() has pointed this render at another render's scene/camera/renderer. */
  protected attached = false;

  private running = false;
  private frameHandle = 0;
  private lastFrameTime = 0;
  private onScreen = true; // for pauseHidden
  private contextLost = false; // true while the WebGL context is lost (e.g. evicted past the browser cap)
  private stats?: Stats;
  private intersectionObserver?: IntersectionObserver;
  private resizeObserver?: ResizeObserver;
  /** Per-frame callbacks (e.g. animated-texture frame advance), invoked in the render loop. */
  private frameUpdaters: Array<(now: number) => void> = [];

  /** Register a callback invoked each rendered frame with the current timestamp. */
  protected addFrameUpdater(fn: (now: number) => void): void {
    this.frameUpdaters.push(fn);
  }

  /** Drop all registered per-frame callbacks (called when a renderer clears its meshes). */
  protected clearFrameUpdaters(): void {
    this.frameUpdaters = [];
  }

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
    if (camera.zoom && camera.zoom !== 1) {
      const cam = this.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
      cam.zoom = camera.zoom;
      cam.updateProjectionMatrix();
    }

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height);
    this.element.appendChild(this.renderer.domElement);

    // Handle WebGL context loss. Browsers cap simultaneous live contexts (~16) and evict the oldest;
    // a lost context makes THREE throw inside render() (gl.getShaderInfoLog() returns null →
    // `.trim()` of null), which would spam every frame. Pause drawing while lost, resume on restore.
    this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.onContextRestored);

    // Optional SSAA: route rendering through an EffectComposer that supersamples the scene
    // (renders it several times per frame, jittered) for the smoothest geometry edges. The
    // SSAARenderPass holds the scene/camera by reference, so it always draws the current scene.
    // OutputPass performs the final colour-space conversion to the canvas.
    if (this.options.ssaa) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setSize(width, height);
      const ssaaPass = new SSAARenderPass(this.scene, this.camera);
      ssaaPass.unbiased = true;
      this.composer.addPass(ssaaPass);
      this.composer.addPass(new OutputPass());
    }

    if (this.options.shadows) this.initShadows();

    if (this.options.showAxes) this.scene.add(new THREE.AxesHelper(16));
    if (this.options.showGrid) this.scene.add(new THREE.GridHelper(32, 32));

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...camera.target);
    applyControlsOptions(this.controls, this.options.controls);

    if (this.options.enableStats) {
      this.stats = new Stats();
      this.stats.dom.style.position = "absolute";
      this.element.appendChild(this.stats.dom);
    }

    // pauseHidden: track on-screen visibility of the canvas so the loop can skip rendering.
    if (this.options.pauseHidden && typeof IntersectionObserver !== "undefined") {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const e of entries) this.onScreen = e.isIntersecting;
        },
        { threshold: 0 },
      );
      this.intersectionObserver.observe(this.renderer.domElement);
    }

    // Auto-resize the canvas to follow the host element's size.
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.element);
    }
  }

  /**
   * Create shadow infrastructure: enable the renderer's shadow map, add a shadow-casting
   * DirectionalLight and a transparent ShadowMaterial ground plane. Both are tagged
   * userData.shadowInfra so configureShadows() excludes them from the content bounds. The blocks'
   * own MeshBasicMaterial ignores the light (so the baked face shading is preserved); the light
   * exists only to drive the shadow map, which the ShadowMaterial ground catches.
   */
  private initShadows(): void {
    if (!this.renderer) return;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const light = new THREE.DirectionalLight(0xffffff, 1);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    light.userData.shadowInfra = true;
    light.target.userData.shadowInfra = true;
    this.scene.add(light, light.target);
    this.shadowLight = light;

    // Faint visible floor (drawn first) so the shadow reads on any backdrop, incl. a dark canvas.
    const floorTex = makeShadowFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: floorTex,
        color: floorTex ? 0xffffff : 0xbcbcbc,
        transparent: true,
        opacity: floorTex ? 1 : 0.45,
        depthWrite: false,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = -1;
    floor.userData.shadowInfra = true;
    this.scene.add(floor);
    this.shadowFloor = floor;

    // ShadowMaterial catcher (drawn over the floor) — darkens it where the shadow falls.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShadowMaterial({ opacity: 0.4, depthWrite: false }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.userData.shadowInfra = true;
    this.scene.add(ground);
    this.shadowGround = ground;
  }

  /**
   * Once the scene has content, size/position the ground + light + shadow frustum to the content's
   * bounding box and flag every content mesh as a shadow caster. Runs once (the first frame that
   * has content); a later re-render with different bounds keeps the original framing.
   */
  private configureShadows(): void {
    if (this.shadowsConfigured || !this.shadowGround || !this.shadowLight) return;
    const box = new THREE.Box3();
    let hasContent = false;
    this.scene.traverse((o) => {
      if (o.userData.shadowInfra) return;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        box.expandByObject(mesh, true); // precise: covers all InstancedMesh instances
        hasContent = true;
      }
    });
    if (!hasContent || box.isEmpty()) return; // wait until the subclass has added meshes

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 16;

    // Ground just below the content, scaled wide so the shadow never clips its edge; the visible
    // floor sits a hair lower and is sized so the shadow falls within its faded disc.
    this.shadowGround.position.set(center.x, box.min.y - 0.01, center.z);
    this.shadowGround.scale.set(maxDim * 6, maxDim * 6, 1);
    this.shadowFloor?.position.set(center.x, box.min.y - 0.02, center.z);
    this.shadowFloor?.scale.set(maxDim * 5, maxDim * 5, 1);

    // Light high and to the back-left so the shadow falls forward-right, toward the default
    // camera side (+x/+z) rather than hiding behind the model.
    this.shadowLight.position.set(
      center.x - maxDim,
      box.max.y + maxDim * 1.6,
      center.z - maxDim * 0.7,
    );
    this.shadowLight.target.position.copy(center);

    // Orthographic shadow frustum sized to cover the content.
    const cam = this.shadowLight.shadow.camera;
    const r = maxDim * 1.6;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 0.1;
    cam.far = maxDim * 8;
    cam.updateProjectionMatrix();

    this.shadowsConfigured = true;
  }

  /**
   * Resize the renderer + camera to the given size (defaults to the host element's current
   * size). Keeps perspective aspect / orthographic frustum in sync.
   */
  resize(width?: number, height?: number): void {
    if (!this.renderer) return;
    const w = width ?? this.element.clientWidth;
    const h = height ?? this.element.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    if (this.camera instanceof THREE.PerspectiveCamera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    } else if (this.camera instanceof THREE.OrthographicCamera) {
      this.camera.left = -w / 2;
      this.camera.right = w / 2;
      this.camera.top = h / 2;
      this.camera.bottom = -h / 2;
      this.camera.updateProjectionMatrix();
    }
  }

  protected addToScene(obj: THREE.Object3D): void {
    obj.userData.renderType = this.renderType;
    this.scene.add(obj);
  }

  /**
   * Fire a `${renderType}Render` CustomEvent on the host element when a render() completes — the v1
   * lifecycle hook (e.g. "modelRender" with `{models}`, "combinedRender" with `{renders}`). The
   * event bubbles; its `detail` always carries `render` (this instance) plus any per-renderer
   * extras, so a page can react to "the X is ready" (resize, screenshot, reveal) without polling.
   */
  protected dispatchRenderEvent(detail: Record<string, unknown> = {}): void {
    if (typeof CustomEvent === "undefined" || !this.element) return;
    this.element.dispatchEvent(
      new CustomEvent(`${this.renderType}Render`, {
        detail: { render: this, ...detail },
        bubbles: true,
      }),
    );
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
    const loop = (now: number) => {
      if (!this.running) return;
      this.frameHandle = requestAnimationFrame(loop);

      // pauseHidden: skip rendering while the canvas is scrolled off-screen or the tab is hidden.
      if (this.options.pauseHidden && (!this.onScreen || this.isDocumentHidden())) return;

      // Don't draw on a lost context — THREE throws inside render() until it's restored.
      if (this.contextLost) return;

      // frameRateLimit: throttle to at most N renders per second (-1 = uncapped).
      const limit = this.options.frameRateLimit;
      if (limit > 0) {
        if (now - this.lastFrameTime < 1000 / limit) return;
        this.lastFrameTime = now;
      }

      this.stats?.begin();
      this.controls?.update();
      if (this.options.shadows) this.configureShadows();
      for (const update of this.frameUpdaters) update(now);
      if (this.composer) this.composer.render();
      else if (this.renderer) this.renderer.render(this.scene, this.camera);
      this.stats?.end();
    };
    this.frameHandle = requestAnimationFrame(loop);
  }

  private isDocumentHidden(): boolean {
    return typeof document !== "undefined" && document.hidden;
  }

  // preventDefault() signals the browser we'll handle restoration, so it fires webglcontextrestored.
  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly onContextRestored = (): void => {
    this.contextLost = false;
  };

  stop(): void {
    this.running = false;
    if (this.frameHandle) cancelAnimationFrame(this.frameHandle);
  }

  /**
   * Data-URL screenshot of the canvas. With `trim`, the transparent border is cropped away
   * so the image is tight around the rendered content.
   */
  toImage(trim = false, mime = "image/png"): string {
    if (!this.renderer) return "";
    // Draw the current scene synchronously so the snapshot is current regardless of the animation
    // loop — e.g. in a background/hidden tab where requestAnimationFrame is throttled and the loop
    // isn't painting. Skip when attached (the host owns rendering for the shared scene).
    if (!this.contextLost && !this.attached) {
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
    }
    const canvas = this.renderer.domElement;
    if (!trim || typeof document === "undefined") return canvas.toDataURL(mime);

    const w = canvas.width;
    const h = canvas.height;
    const src = document.createElement("canvas");
    src.width = w;
    src.height = h;
    const sctx = src.getContext("2d");
    if (!sctx) return canvas.toDataURL(mime);
    sctx.drawImage(canvas, 0, 0);
    const data = sctx.getImageData(0, 0, w, h).data;

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3]! > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX) return canvas.toDataURL(mime); // fully transparent — nothing to trim

    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const out = document.createElement("canvas");
    out.width = cw;
    out.height = ch;
    out.getContext("2d")?.drawImage(src, minX, minY, cw, ch, 0, 0, cw, ch);
    return out.toDataURL(mime);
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
    this.intersectionObserver?.disconnect();
    this.resizeObserver?.disconnect();
    this.stats?.dom.remove();
    // An attached child shares the host's renderer — do NOT dispose or remove it here
    // (that would kill the shared renderer for all siblings). The host (CombinedRender)
    // disposes the renderer once in its own dispose(), where attached=false.
    if (!this.attached) {
      this.composer?.dispose();
      for (const m of [this.shadowGround, this.shadowFloor]) {
        if (!m) continue;
        m.geometry.dispose();
        const mat = m.material as THREE.MeshBasicMaterial | THREE.Material;
        (mat as THREE.MeshBasicMaterial).map?.dispose();
        mat.dispose();
      }
      this.renderer?.domElement.removeEventListener("webglcontextlost", this.onContextLost);
      this.renderer?.domElement.removeEventListener("webglcontextrestored", this.onContextRestored);
      // Force the GPU context to be released now rather than at GC, so churning many renderers
      // (e.g. a large gallery) doesn't pile up live contexts and trip the browser's ~16 cap.
      this.renderer?.forceContextLoss();
      this.renderer?.dispose();
      this.renderer?.domElement.remove();
    }
  }
}
