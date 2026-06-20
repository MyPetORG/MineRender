import * as THREE from "three";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType } from "../../core/types";
import type { DeepPartial } from "../../core/types";
import { McAssetCloudSource, type AssetSource } from "../../assets/source";
import { AssetCache } from "../../assets/cache";
import { loadTextureImage } from "../../assets/loaders";
import { GUI_POSITIONS, inventorySlot } from "../../formats/gui";
import { layoutGui, buildGuiPlane, type GuiLayer } from "./layout";

export interface GuiRenderOptions extends DeepPartial<RenderOptions> {
  source?: AssetSource;
  showOutlines?: boolean;
}

export function normalizeLayer(layer: GuiLayer | string): GuiLayer {
  return typeof layer === "string" ? { texture: layer } : layer;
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
  const cropW = uv[2] - uv[0];
  const cropH = uv[3] - uv[1];
  const canvas = document.createElement("canvas");
  canvas.width = cropW;
  canvas.height = cropH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)
  ctx.drawImage(image as CanvasImageSource, uv[0], uv[1], cropW, cropH, 0, 0, cropW, cropH);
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

  protected renderType: RenderType = "gui";

  private readonly source: AssetSource;
  private readonly cache = new AssetCache();
  private readonly showOutlines: boolean;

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
   * Render a list of GUI layers. Idempotent: calling again clears prior gui-tagged meshes
   * and re-renders with the new layers.
   *
   * @param layers Array of GuiLayer descriptors or texture-name strings.
   */
  async render(layers: Array<GuiLayer | string>): Promise<void> {
    // Idempotent: clear prior gui-tagged objects (leaves camera/renderer intact on re-renders).
    if (this.scene.children.length > 0) {
      this.clearScene(true);
    }

    // First render: build camera + WebGLRenderer.
    this.initScene();

    const normalized = layers.map(normalizeLayer);

    const images = await Promise.all(
      normalized.map((layer) => loadTextureImage(this.source, layer.texture, this.cache)),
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
          const texture = new THREE.Texture(image as unknown as HTMLImageElement);
          texture.magFilter = THREE.NearestFilter;
          texture.minFilter = THREE.NearestFilter;
          texture.needsUpdate = true;
          material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            side: THREE.DoubleSide,
            alphaTest: 0.5,
          });
        }
      } else {
        // No UV crop — use full image as texture.
        const texture = new THREE.Texture(image as unknown as HTMLImageElement);
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.needsUpdate = true;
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

    this.camera.position.set(0, 0, Math.max(layout.cameraDistance, 1));
    if (this.camera instanceof THREE.PerspectiveCamera) {
      this.camera.fov =
        2 * Math.atan(layout.cameraDistance / (2 * layout.cameraDistance)) * (180 / Math.PI);
      this.camera.updateProjectionMatrix();
    }

    this.start();
  }

  dispose(): void {
    // Free GUI mesh geometries and materials.
    for (const child of this.scene.children) {
      if (child.userData.renderType === this.renderType) {
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => {
                if ((m as THREE.MeshBasicMaterial).map)
                  (m as THREE.MeshBasicMaterial).map!.dispose();
                m.dispose();
              });
            } else {
              const m = obj.material as THREE.MeshBasicMaterial;
              if (m.map) m.map.dispose();
              m.dispose();
            }
          }
        });
      }
    }
    super.dispose();
  }
}
