import * as THREE from "three";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType } from "../../core/types";
import { createTexture } from "../../core/texture";
import type { DeepPartial } from "../../core/types";
import { McAssetCloudSource, type AssetSource } from "../../assets/source";
import { AssetCache } from "../../assets/cache";
import { loadTextureImage } from "../../assets/loaders";
import { GUI_POSITIONS, inventorySlot } from "../../formats/gui";
import { recipe } from "./recipe";
import { layoutGui, buildGuiPlane, type GuiLayer, type GuiLayout } from "./layout";
import type { ContainerSpec, ItemSpec } from "./container";
import { containerBackgroundLayer, slotRect, slotAtPoint, regionPixelRect } from "./container";
import type { SlotRect } from "./container";
import { itemTexturePath, resolveIconKind, renderBlockIconImage } from "./icons";
import { clientToGuiPixel } from "./interaction";

export interface GuiRenderOptions extends DeepPartial<RenderOptions> {
  source?: AssetSource;
  showOutlines?: boolean;
}

/** Internal helper: normalize a layer shorthand (string) to a full GuiLayer descriptor. */
function normalizeLayer(layer: GuiLayer | string): GuiLayer {
  return typeof layer === "string" ? { texture: layer } : layer;
}

/** True when a layer must be fetched by name (no in-memory image provided). */
export function layerNeedsFetch(layer: GuiLayer): boolean {
  return layer.image == null;
}

/**
 * Pure function: compute the source rectangle for a UV crop.
 * Extracted so it can be unit-tested without a DOM or canvas.
 *
 * @param uv           [x1, y1, x2, y2] pixel rectangle inside the source image.
 * @param textureScale Scale factor applied to UV coords (v1 behaviour).
 * @returns            Source-rect params suitable for `drawImage(img, sx, sy, sw, sh, …)`.
 */
export function cropRect(
  uv: [number, number, number, number],
  textureScale: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const sx = uv[0] * textureScale;
  const sy = uv[1] * textureScale;
  const sw = (uv[2] - uv[0]) * textureScale;
  const sh = (uv[3] - uv[1]) * textureScale;
  return { sx, sy, sw, sh };
}

/**
 * Crop an ImageBitmap to a UV sub-region using a 2D canvas.
 * Returns null if a 2D canvas context is unavailable (e.g. pure jsdom without canvas).
 *
 * v1 equivalent: the img.onload → canvas.getContext("2d").drawImage crop path.
 *
 * @param image  The source ImageBitmap (or any object with width/height that can be drawn).
 * @param uv     [x1, y1, x2, y2] pixel rectangle inside the source image.
 */
export function cropToCanvas(
  image: ImageBitmap | HTMLImageElement,
  uv: [number, number, number, number],
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const { sx, sy, sw, sh } = cropRect(uv, 1);
  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // The source bitmap arrives VERTICALLY PRE-FLIPPED: loadImage bakes
  // imageOrientation:"flipY" into every ImageBitmap (THREE ignores `.flipY`
  // for ImageBitmap sources). This cropped CANVAS, however, IS re-flipped by
  // THREE at upload (flipY:true is the default for canvas sources), so the
  // two flips cancel and the pixels come out upright — but the uv window
  // itself must be read from the FLIPPED source: y counts from the BOTTOM of
  // the original texture. Cropping at the un-adjusted sy read the wrong band
  // (e.g. generic_54's player-inventory half instead of the chest half).
  const syFlipped = image.height - (sy + sh);
  // drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)
  ctx.drawImage(image as CanvasImageSource, sx, syFlipped, sw, sh, 0, 0, sw, sh);
  return canvas;
}

/**
 * Scale any image source (HTMLImageElement, HTMLCanvasElement, ImageBitmap, …) to
 * an exact `targetW × targetH` canvas using bilinear scaling via drawImage.
 * Returns null when a 2D canvas context is unavailable (e.g. pure jsdom without canvas).
 *
 * Used to normalise block-icon images (default 48 px) down to the 16 px slot-content
 * size so that `layoutGui`'s `pos`-layer centering places them correctly in their cell.
 */
export function scaleImageToCanvas(
  image: CanvasImageSource,
  targetW: number,
  targetH: number,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, targetW, targetH);
  return canvas;
}

/**
 * Build a classic magenta/black missing-texture checker canvas (2×2 checkerboard).
 * Top-left and bottom-right quadrants: magenta (#FF00FF). Top-right and bottom-left: black.
 * If a 2D context is unavailable (e.g. pure jsdom without canvas), returns the blank canvas.
 *
 * @param size Side length in pixels (default 16).
 */
export function buildMissingTextureCanvas(size = 16): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const half = size / 2;
  // Top-left: magenta
  ctx.fillStyle = "#FF00FF";
  ctx.fillRect(0, 0, half, half);
  // Top-right: black
  ctx.fillStyle = "#000000";
  ctx.fillRect(half, 0, half, half);
  // Bottom-left: black
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, half, half, half);
  // Bottom-right: magenta
  ctx.fillStyle = "#FF00FF";
  ctx.fillRect(half, half, half, half);
  return canvas;
}

/**
 * Build a MeshBasicMaterial with a Nearest-filter texture from a canvas element.
 * Exported for unit testing the positive-material guard (carry #6).
 */
export function buildLayerMaterial(canvas: HTMLCanvasElement): THREE.MeshBasicMaterial {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  // flipY MUST be false here. This canvas is drawn from an ImageBitmap that
  // loaders.ts already baked with imageOrientation:"flipY". The item path
  // (THREE.Texture(bitmap)) leaves that single bake as the final flip and
  // renders upright. A CanvasTexture, however, applies flipY:true by default,
  // which would flip a SECOND time — mirroring the background vertically. The
  // slot grid is symmetric so the mirror is nearly invisible, except the
  // container's ~18px top title bar has no bottom counterpart, so the mirror
  // shifts every slot row down by one relative to the item layer. Disabling
  // flipY keeps the single baked flip, matching the item path exactly.
  texture.flipY = false;
  texture.needsUpdate = true;
  return new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
    alphaTest: 0.5,
  });
}

export class GuiRender extends Render {
  static readonly Positions = GUI_POSITIONS;
  static readonly inventorySlot = inventorySlot;
  static readonly recipe = recipe;

  protected renderType: RenderType = "gui";

  private readonly source: AssetSource;
  private readonly cache = new AssetCache();
  private readonly showOutlines: boolean;
  private initialized = false;
  private lastContainer: ContainerSpec | null = null;
  /** Layout of the last render, retained so resize() can re-frame the camera. */
  private lastLayout: GuiLayout | null = null;

  private readonly slotClickCbs = new Set<(i: number) => void>();
  private readonly slotHoverCbs = new Set<(i: number | null) => void>();
  private _pdHandler: ((e: PointerEvent) => void) | null = null;
  private _pmHandler: ((e: PointerEvent) => void) | null = null;
  /** The current GUI content group — affordance meshes are added as children. */
  private guiGroup: THREE.Object3D | null = null;

  constructor(options: GuiRenderOptions = {}, element?: HTMLElement) {
    super(
      options,
      {
        controls: { enabled: true, zoom: true, rotate: false, pan: true },
        camera: { type: "perspective", x: 0, y: 0, z: 50, target: [0, 0, 0] },
      },
      element,
    );
    this.source = options.source ?? new McAssetCloudSource();
    this.showOutlines = options.showOutlines ?? false;
  }

  /**
   * Register a callback invoked whenever the user clicks on an occupied slot.
   * Returns an unsubscribe function.
   */
  onSlotClick(cb: (i: number) => void): () => void {
    this.slotClickCbs.add(cb);
    return () => this.slotClickCbs.delete(cb);
  }

  /**
   * Register a callback invoked whenever the pointer moves over a slot (or leaves — `null`).
   * Returns an unsubscribe function.
   */
  onSlotHover(cb: (i: number | null) => void): () => void {
    this.slotHoverCbs.add(cb);
    return () => this.slotHoverCbs.delete(cb);
  }

  /** Map a PointerEvent on the canvas to a GUI slot index, or null if no hit. */
  private hitFromEvent(e: PointerEvent): number | null {
    if (!this.lastContainer || !this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const { x, y } = clientToGuiPixel({ clientX: e.clientX, clientY: e.clientY, rect, spec: this.lastContainer });
    return slotAtPoint(x, y, this.lastContainer);
  }

  /** Attach pointer listeners to the canvas (called from initScene). */
  private attachPointerListeners(): void {
    if (typeof document === "undefined" || !this.renderer) return;
    this._pdHandler = (e: PointerEvent) => {
      const slot = this.hitFromEvent(e);
      if (slot !== null) this.slotClickCbs.forEach((cb) => cb(slot));
    };
    this._pmHandler = (e: PointerEvent) => {
      const slot = this.hitFromEvent(e);
      this.slotHoverCbs.forEach((cb) => cb(slot));
    };
    this.renderer.domElement.addEventListener("pointerdown", this._pdHandler);
    this.renderer.domElement.addEventListener("pointermove", this._pmHandler);
  }

  /** Detach pointer listeners from the canvas (called from dispose). */
  private detachPointerListeners(): void {
    if (!this.renderer) return;
    if (this._pdHandler) {
      this.renderer.domElement.removeEventListener("pointerdown", this._pdHandler);
      this._pdHandler = null;
    }
    if (this._pmHandler) {
      this.renderer.domElement.removeEventListener("pointermove", this._pmHandler);
      this._pmHandler = null;
    }
  }

  /** Remove and free only this renderer's GUI objects; preserves camera/renderer. */
  private disposeGuiMeshes(): void {
    for (const child of [...this.scene.children]) {
      if (child.userData.renderType !== "gui") continue;
      this.scene.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.LineSegments) {
          node.geometry?.dispose();
          const mat = node.material as THREE.Material | THREE.Material[];
          const mats = Array.isArray(mat) ? mat : [mat];
          for (const m of mats) {
            // GUI uses CanvasTexture maps — must free them to avoid GPU leaks.
            if ((m as THREE.MeshBasicMaterial).map) (m as THREE.MeshBasicMaterial).map!.dispose();
            m.dispose();
          }
        }
      });
    }
  }

  /**
   * Render a list of GUI layers. Idempotent: calling again clears prior gui-tagged meshes
   * and re-renders with the new layers.
   *
   * @param layers Array of GuiLayer descriptors or texture-name strings.
   */
  async render(layers: Array<GuiLayer | string>): Promise<void> {
    // Attached path: clear only this type's prior meshes in the shared scene.
    // Do NOT call initScene() (scene/camera/renderer already shared from the host).
    // Do NOT add a light (GuiRender uses MeshBasicMaterial so no light needed regardless).
    // Do NOT call start() (host runs the rAF loop).
    //
    // Non-attached: First render builds camera + WebGLRenderer. Subsequent calls reuse the
    // existing renderer/canvas and only swap the GUI meshes, avoiding re-creation.
    if (this.attached) {
      this.disposeGuiMeshes();
    } else if (!this.initialized) {
      this.initScene();
      this.attachPointerListeners();
      this.initialized = true;
    } else {
      this.disposeGuiMeshes();
    }
    // Null out guiGroup during the async image-loading window so affordance helpers safely
    // no-op rather than attaching to a group that has already been removed from the scene.
    this.guiGroup = null;

    const normalized = layers.map(normalizeLayer);

    const images = await Promise.all(
      normalized.map((layer) => {
        if (!layerNeedsFetch(layer)) return Promise.resolve(layer.image as ImageBitmap);
        return loadTextureImage(this.source, layer.texture, this.cache).catch((err) => {
          console.warn(`[GuiRender] Failed to load texture "${layer.texture}":`, err);
          return buildMissingTextureCanvas() as unknown as ImageBitmap;
        });
      }),
    );
    const imageSizes = images.map((img): [number, number] => [img.width, img.height]);

    const layout = layoutGui(normalized, imageSizes);

    const group = new THREE.Object3D();

    layout.planes.forEach((planed, i) => {
      const layer = normalized[i]!;
      const image = images[i]!;

      let material: THREE.MeshBasicMaterial;

      if (layer.uv) {
        // Scale the UV coords by textureScale (v1 behaviour).
        const scale = layer.textureScale ?? 1;
        const scaledUv: [number, number, number, number] = [
          layer.uv[0] * scale,
          layer.uv[1] * scale,
          layer.uv[2] * scale,
          layer.uv[3] * scale,
        ];

        const cropped = cropToCanvas(image, scaledUv);
        if (cropped) {
          material = buildLayerMaterial(cropped);
        } else {
          // Fallback: full texture (canvas unavailable; jsdom without canvas).
          const texture = createTexture(image);
          material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            side: THREE.DoubleSide,
            alphaTest: 0.5,
          });
        }
      } else {
        // No UV crop — use full image as texture.
        const texture = createTexture(image);
        material = new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          side: THREE.DoubleSide,
          alphaTest: 0.5,
        });
      }

      const mesh = buildGuiPlane(planed, material);

      if (planed.layer !== undefined) {
        this.camera.layers.enable(planed.layer);
      }

      if (this.showOutlines) {
        const box = new THREE.BoxHelper(mesh, 0xff0000);
        if (planed.layer !== undefined) box.layers.set(planed.layer);
        group.add(box);
      }

      group.add(mesh);
    });

    group.position.set(layout.groupOffset[0], layout.groupOffset[1], 0);
    this.addToScene(group);
    this.guiGroup = group;

    // When attached to a CombinedRender, do NOT mutate the shared camera — GUI framing
    // would clobber the shared 3D camera used by skin/model/entity children.
    // (CombinedRender is intended for 3D renderers; GUI-in-combined is degenerate.)
    this.lastLayout = layout;
    if (!this.attached) {
      this.applyCameraFraming(layout);
    }

    if (!this.attached) this.start();
    this.dispatchRenderEvent();
  }

  /**
   * Point the camera at the GUI and pick a FOV that fits the WHOLE layout in the
   * canvas: the vertical FOV frames layout.height directly, and when the canvas is
   * narrower than the layout's aspect ratio (width / camera.aspect > height, e.g. a
   * wide 6-row container in a narrow sidebar), the frame height is grown so the
   * width fits too instead of cropping columns off both sides.
   */
  private applyCameraFraming(layout: Pick<GuiLayout, "width" | "height" | "cameraDistance">): void {
    const cameraDistance = Math.max(layout.cameraDistance, 1);
    this.camera.position.set(0, 0, cameraDistance);
    if (this.camera instanceof THREE.PerspectiveCamera) {
      const aspect = this.camera.aspect > 0 ? this.camera.aspect : 1;
      const frameHeight = Math.max(layout.height, layout.width / aspect);
      this.camera.fov = 2 * Math.atan(frameHeight / (2 * cameraDistance)) * (180 / Math.PI);
      this.camera.updateProjectionMatrix();
    }
  }

  /** Re-frame after a canvas resize — the fitting FOV depends on the new aspect. */
  override resize(width?: number, height?: number): void {
    super.resize(width, height);
    if (!this.attached && this.lastLayout) {
      this.applyCameraFraming(this.lastLayout);
    }
  }

  /**
   * Convenience method: render a container background plus a set of items/blocks in their slots.
   * Items are rendered as flat textures; blocks are pre-rendered to an offscreen image first.
   *
   * @param spec   Container specification (rows).
   * @param items  Map from slot index to item/block material.
   */
  async renderContainer(spec: ContainerSpec, items: Map<number, ItemSpec>): Promise<void> {
    const layers: Array<GuiLayer | string> = [containerBackgroundLayer(spec)];

    // The slot content area is 16×16 px (an 18×18 slot cell with a 1 px inset on each side).
    // `layoutGui` centres a pos-layer using (uvW/2, uvH/2) as the half-extents, so every
    // slot icon MUST be exactly SLOT_ICON_SIZE × SLOT_ICON_SIZE for the centering math to
    // seat it correctly inside its 18×18 cell regardless of the source image dimensions.
    const SLOT_ICON_SIZE = 16;

    // Items: flat texture layers (cheap). Blocks: pre-rendered image layers.
    for (const [index, item] of items) {
      try {
        const kind = await resolveIconKind(item.material, this.source, this.cache);
        const r = slotRect(index, spec);
        if (kind === "block") {
          const img = await renderBlockIconImage(item.material, this.source);
          // Scale the block icon (default 48 px) down to the canonical slot-content size so
          // layoutGui's pos-layer centering seats it at the same position as a 16 px item icon.
          const scaled = scaleImageToCanvas(img as unknown as CanvasImageSource, SLOT_ICON_SIZE, SLOT_ICON_SIZE);
          const icon = scaled ?? (img as unknown as ImageBitmap);
          layers.push({ texture: "", image: icon as unknown as ImageBitmap, pos: [r.x, r.y], name: `slot-${index}` });
        } else {
          // Flat path. Pane-style blocks (glass panes, iron bars) fall through
          // resolveIconKind as "item" — their block models are multipart-only
          // (`_post`/`_side`, no `block/<name>.json`) and MC 26.2 removed their
          // `models/item` files — yet their flat texture lives under `block/`.
          // Fallback chain: `item/<name>` → `block/<name>` → for `*_pane`,
          // `block/<base>` (glass panes have no texture of their own; vanilla
          // renders their item icon with the full glass block texture). All
          // misses throw into the placeholder path below.
          const flat = itemTexturePath(item.material);
          const candidates = [flat, flat.replace(/^item\//, "block/")];
          if (flat.endsWith("_pane")) {
            candidates.push(flat.replace(/^item\//, "block/").replace(/_pane$/, ""));
          }
          let texture: string | null = null;
          for (const candidate of candidates) {
            try {
              await loadTextureImage(this.source, candidate, this.cache);
              texture = candidate;
              break;
            } catch {
              // try the next candidate
            }
          }
          if (texture == null) throw new Error(`no flat texture for "${item.material}" (tried ${candidates.join(", ")})`);
          layers.push({ texture, pos: [r.x, r.y], name: `slot-${index}` });
        }
      } catch (err) {
        console.warn(`[GuiRender] Failed to render item "${item.material}" in slot ${index}:`, err);
        // Push a placeholder missing-texture layer for this slot so one bad item
        // never aborts the whole container render.
        const r = slotRect(index, spec);
        layers.push({
          texture: "",
          image: buildMissingTextureCanvas() as unknown as ImageBitmap,
          pos: [r.x, r.y],
          name: `slot-${index}-missing`,
        });
      }
    }
    this.lastContainer = spec; // retained for hit-testing (Task 7)
    await this.render(layers);
  }

  // ─── Affordance helpers ─────────────────────────────────────────────────────

  /**
   * Map a GUI-pixel rect to a THREE.js plane center in group-local space.
   * Uses the same convention as layoutGui: ox = w/2 + x, oy = -(h/2 + y).
   */
  private slotRectToLocal(r: SlotRect): { cx: number; cy: number; w: number; h: number } {
    return { cx: r.w / 2 + r.x, cy: -(r.h / 2 + r.y), w: r.w, h: r.h };
  }

  /**
   * Build a semi-transparent quad mesh tagged as an affordance.
   * Placed slightly in front (z = 0.5) so it is not occluded by item planes.
   */
  private buildAffordanceQuad(
    r: SlotRect,
    color: number,
    opacity: number,
  ): THREE.Mesh<THREE.PlaneGeometry> {
    const { cx, cy, w, h } = this.slotRectToLocal(r);
    const geometry = new THREE.PlaneGeometry(w, h);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(cx, cy, 0.5);
    mesh.userData = { renderType: "gui", affordance: true };
    return mesh;
  }

  /**
   * Build a line-loop outline around a slot rect, tagged as an affordance.
   * Placed slightly in front (z = 0.5).
   */
  private buildAffordanceOutline(r: SlotRect, color: number): THREE.LineSegments {
    const { cx, cy, w, h } = this.slotRectToLocal(r);
    const hw = w / 2;
    const hh = h / 2;
    // Line segments: 4 edges of the rect (8 vertices = 4 pairs)
    const positions = new Float32Array([
      -hw, -hh, 0,  hw, -hh, 0,  // bottom
       hw, -hh, 0,  hw,  hh, 0,  // right
       hw,  hh, 0, -hw,  hh, 0,  // top
      -hw,  hh, 0, -hw, -hh, 0,  // left
    ]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({ color });
    const lines = new THREE.LineSegments(geometry, material);
    lines.position.set(cx, cy, 0.5);
    lines.userData = { renderType: "gui", affordance: true };
    return lines;
  }

  /**
   * Highlight a single slot with a semi-transparent colored quad.
   * Draws on top of slot content (z = 0.5 offset within the content group).
   *
   * @param index Slot index.
   * @param opts  Optional color (hex, default 0xffff00) and opacity (0–1, default 0.35).
   */
  highlightSlot(index: number, opts?: { color?: number; opacity?: number }): void {
    if (!this.guiGroup || !this.lastContainer) return;
    const color = opts?.color ?? 0xffff00;
    const opacity = opts?.opacity ?? 0.35;
    const r = slotRect(index, this.lastContainer);
    const mesh = this.buildAffordanceQuad(r, color, opacity);
    this.guiGroup.add(mesh);
  }

  /**
   * Remove all affordance-tagged objects from the current GUI group,
   * disposing their geometry and materials to avoid GPU leaks.
   * Does NOT remove non-affordance slot content.
   */
  clearHighlights(): void {
    if (!this.guiGroup) return;
    for (const child of [...this.guiGroup.children]) {
      if (!child.userData.affordance) continue;
      this.guiGroup.remove(child);
      // Affordance objects are flat (no sub-children), so dispose the top-level
      // geometry and material directly rather than traversing.
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry?.dispose();
        const mat = child.material as THREE.Material | THREE.Material[];
        const mats = Array.isArray(mat) ? mat : [mat];
        for (const m of mats) m.dispose();
      }
    }
  }

  /**
   * Draw an outline around each slot in `indices`.
   *
   * @param indices Array of slot indices to outline.
   * @param opts    Optional color (hex, default 0x00aaff).
   */
  outlineSlots(indices: number[], opts?: { color?: number }): void {
    if (!this.guiGroup || !this.lastContainer) return;
    const color = opts?.color ?? 0x00aaff;
    for (const index of indices) {
      const r = slotRect(index, this.lastContainer);
      const lines = this.buildAffordanceOutline(r, color);
      this.guiGroup.add(lines);
    }
  }

  /**
   * Draw a semi-transparent colored rectangle over a region of slots.
   *
   * @param region Region descriptor: col, row, width (in slots), height (in slots).
   * @param opts   Optional color (hex, default 0x00ff88).
   */
  regionRect(
    region: { col: number; row: number; width: number; height: number },
    opts?: { color?: number },
  ): void {
    if (!this.guiGroup || !this.lastContainer) return;
    const color = opts?.color ?? 0x00ff88;
    const r = regionPixelRect(region, this.lastContainer);
    const mesh = this.buildAffordanceQuad(r, color, 0.3);
    this.guiGroup.add(mesh);
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  override dispose(): void {
    this.detachPointerListeners();
    this.disposeGuiMeshes();
    super.dispose();
  }
}
