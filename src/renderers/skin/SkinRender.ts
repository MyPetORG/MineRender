// src/renderers/skin/SkinRender.ts
import * as THREE from "three";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType, DeepPartial } from "../../core/types";
import { buildSkinGeometry } from "./geometry";

export interface SkinRenderOptions extends DeepPartial<RenderOptions> {
  slim?: boolean;
  // cape rendering not yet implemented
  cape?: boolean;
}

export class SkinRender extends Render {
  protected renderType: RenderType = "skin";
  private readonly slim: boolean;

  constructor(options: SkinRenderOptions = {}, element?: HTMLElement) {
    super(
      options,
      { camera: { x: 20, y: 25, z: 30, target: [0, 0, 0], type: "perspective" } },
      element,
    );
    this.slim = options.slim ?? false;
  }

  async render(skin: string | ImageBitmap | HTMLImageElement): Promise<void> {
    if (this.attached) {
      // Attached path: clear prior skin-tagged meshes in the shared scene, then re-add.
      // Do NOT call initScene() (scene/camera/renderer already shared from the host).
      // Do NOT add a light (CombinedRender adds one shared ambient light).
      // Do NOT call start() (host runs the rAF loop).
      this.clearScene(true);
    } else {
      this.initScene();
      this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    }

    const texture = await this.toTexture(skin);
    const group = buildSkinGeometry(this.slim);
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) (obj.material as THREE.MeshBasicMaterial).map = texture;
    });
    this.addToScene(group);

    if (!this.attached) this.start();
  }

  private async toTexture(skin: string | ImageBitmap | HTMLImageElement): Promise<THREE.Texture> {
    let image: ImageBitmap | HTMLImageElement;
    if (typeof skin === "string") {
      const blob = await (await fetch(skin)).blob();
      image = await createImageBitmap(blob);
    } else {
      image = skin;
    }
    const texture = new THREE.Texture(image as unknown as HTMLImageElement);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }
}
