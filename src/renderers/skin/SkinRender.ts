// src/renderers/skin/SkinRender.ts
import * as THREE from "three";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType, DeepPartial } from "../../core/types";
import { buildSkinGeometry, buildCape } from "./geometry";
import { detectSlim } from "./slim";
import { resolveSkinUrl, isSkinSource, type SkinSource } from "./source";

export type { SkinSource };

export interface SkinRenderOptions extends DeepPartial<RenderOptions> {
  slim?: boolean;
  /** URL of a 64x32 cape texture to render on the player's back. */
  cape?: string;
}

export class SkinRender extends Render {
  protected renderType: RenderType = "skin";
  // undefined → auto-detect slim/classic from the texture; a boolean forces the model.
  private readonly slimOption: boolean | undefined;
  private readonly capeUrl: string | undefined;
  private initialized = false;

  constructor(options: SkinRenderOptions = {}, element?: HTMLElement) {
    super(
      options,
      { camera: { x: 20, y: 25, z: 30, target: [0, 0, 0], type: "perspective" } },
      element,
    );
    this.slimOption = options.slim;
    this.capeUrl = options.cape;
  }

  /** Remove and free only this renderer's skin objects; preserves camera/light/renderer. */
  private disposeSkinMeshes(): void {
    for (const child of [...this.scene.children]) {
      if (child.userData.renderType !== "skin") continue;
      this.scene.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry?.dispose();
          const mat = node.material as THREE.Material | THREE.Material[] | undefined;
          const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
          for (const m of mats) {
            const mm = m as THREE.MeshBasicMaterial;
            if (mm.map) mm.map.dispose();
            m.dispose();
          }
        }
      });
    }
  }

  async render(skin: string | SkinSource | ImageBitmap | HTMLImageElement): Promise<void> {
    if (this.attached) {
      // Attached path: clear only this type's prior meshes in the shared scene.
      // Do NOT call initScene() (scene/camera/renderer already shared from the host).
      // Do NOT add a light (CombinedRender adds one shared ambient light).
      // Do NOT call start() (host runs the rAF loop).
      this.disposeSkinMeshes();
    } else if (!this.initialized) {
      this.initScene();
      this.initialized = true;
      // Add ambient light without tagging renderType so it survives re-render clears.
      this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    } else {
      this.disposeSkinMeshes();
    }

    const { image, slim } = await this.loadSkinImage(skin);
    const texture = this.makeTexture(image);
    // image.height is 64 (modern) or 32 (legacy pre-1.8 layout); drives the UV height + left-limb mirroring.
    // Pre-1.8 skins predate usable overlay alpha (before 1.9 the outer layer rendered as fully opaque),
    // so "no hat" was expressed by leaving the outer-head region opaque. Minecraft's own legacy loader
    // (ImageBufferDownload.setAreaTransparent) transparentizes a completely-opaque outer head layer; we
    // mirror that by dropping the hat overlay (e.g. Notch, whose hat region is solid black). Modern
    // 64x64 skins use real alpha, so they're left untouched even with an intentionally-opaque hat.
    const skipHat = image.height === 32 && this.hatRegionFullyOpaque(image);
    const group = buildSkinGeometry(slim, image.height, skipHat);
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) (obj.material as THREE.MeshBasicMaterial).map = texture;
    });

    if (this.capeUrl) {
      const blob = await (await fetch(this.capeUrl)).blob();
      const capeImage = await createImageBitmap(blob, { imageOrientation: "flipY" });
      group.add(buildCape(this.makeTexture(capeImage)));
    }

    this.addToScene(group);

    if (!this.attached) this.start();
    this.dispatchRenderEvent();
  }

  /**
   * Show or hide a named skin part (v1 parity). Base parts: "head", "body", "rightArm", "leftArm",
   * "rightLeg", "leftLeg"; their second layers: the same name + "Overlay" (e.g. "headOverlay"); and
   * "cape". No-op if the part isn't present (e.g. toggling "cape" with no cape loaded).
   */
  toggleSkinPart(name: string, visible: boolean): void {
    const obj = this.scene.getObjectByName(name);
    if (obj) obj.visible = visible;
  }

  override dispose(): void {
    this.disposeSkinMeshes();
    super.dispose();
  }

  /**
   * Load the skin image and decide the model width. For URL skins we sample the (unflipped)
   * pixels to auto-detect slim/classic when the `slim` option wasn't given; the texture image
   * itself is loaded flipY (THREE.Texture ignores `.flipY` for ImageBitmap). Direct image
   * inputs can't be reliably sampled, so they use the `slim` option (default classic).
   */
  private async loadSkinImage(
    skin: string | SkinSource | ImageBitmap | HTMLImageElement,
  ): Promise<{ image: ImageBitmap | HTMLImageElement; slim: boolean }> {
    // A direct image bypasses fetching; a string/SkinSource resolves to a URL (username→mc-heads,
    // uuid→Crafatar, or a plain URL) which is then fetched.
    if (typeof skin !== "string" && !isSkinSource(skin)) {
      return { image: skin, slim: this.slimOption ?? false };
    }
    const blob = await (await fetch(resolveSkinUrl(skin))).blob();
    let slim = this.slimOption ?? false;
    if (this.slimOption === undefined) {
      const probe = await createImageBitmap(blob); // unflipped, for pixel sampling
      slim = this.detectSlimFromBitmap(probe);
      probe.close();
    }
    const image = await createImageBitmap(blob, { imageOrientation: "flipY" });
    return { image, slim };
  }

  private detectSlimFromBitmap(bmp: ImageBitmap): boolean {
    if (typeof document === "undefined") return false;
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(bmp, 0, 0);
    const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    return detectSlim((x, y) => data[(y * bmp.width + x) * 4 + 3] ?? 0, bmp.height);
  }

  /**
   * True if the head's hat region has no transparency. The image is loaded flipY, so the hat
   * (texture x32-64, y0-16) sits at the bottom (x32-64, y[h-16..h]). Minecraft's legacy skin loader
   * transparentizes a completely-opaque outer head layer (ImageBufferDownload.setAreaTransparent),
   * since pre-1.9 skins couldn't express "no hat" with alpha; callers use this to do the same.
   */
  private hatRegionFullyOpaque(image: ImageBitmap | HTMLImageElement): boolean {
    if (typeof document === "undefined") return false;
    const w = (image as ImageBitmap).width;
    const h = (image as ImageBitmap).height;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(image as unknown as CanvasImageSource, 0, 0);
    const data = ctx.getImageData(32, h - 16, 32, 16).data;
    for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) return false;
    return true;
  }

  private makeTexture(image: ImageBitmap | HTMLImageElement): THREE.Texture {
    const texture = new THREE.Texture(image as unknown as HTMLImageElement);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }
}
