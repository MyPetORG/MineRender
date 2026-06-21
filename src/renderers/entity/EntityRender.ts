// src/renderers/entity/EntityRender.ts
import * as THREE from "three";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType, DeepPartial } from "../../core/types";
import { McAssetCloudSource, type AssetSource } from "../../assets/source";
import { AssetCache } from "../../assets/cache";
import { loadJson, loadTextureImage } from "../../assets/loaders";
import { resolveEntityModel, type EntityModelJson } from "../../formats/entity";
import { buildEntityModel } from "./geometry";

export interface EntityInput {
  model: string;
  texture: string;
  textureScale?: number;
}

/** Options extend DeepPartial<RenderOptions> so nested camera/canvas can be partially specified. */
export interface EntityRenderOptions extends DeepPartial<RenderOptions> {
  /** Where textures resolve from (standard MC assets; defaults to the public CDN). */
  source?: AssetSource;
  /**
   * Where entity model JSONs resolve from. These use MineRender's own
   * `/res/models/entities/<name>.json` format, which is NOT on the public CDN,
   * so consumers typically point this at a local/bundled source. Defaults to `source`.
   */
  modelSource?: AssetSource;
  showOutlines?: boolean;
}

function normalizeInput(input: EntityInput | string): EntityInput {
  if (typeof input === "string") {
    return { model: input, texture: input, textureScale: 1 };
  }
  return { textureScale: 1, ...input };
}

export class EntityRender extends Render {
  protected renderType: RenderType = "entity";
  private readonly source: AssetSource;
  private readonly modelSource: AssetSource;
  private readonly cache = new AssetCache();
  private initialized = false;

  constructor(options: EntityRenderOptions = {}, element?: HTMLElement) {
    super(
      options,
      { camera: { type: "perspective", x: 35, y: 25, z: 20, target: [0, 16, 0] } },
      element,
    );
    this.source = options.source ?? new McAssetCloudSource();
    this.modelSource = options.modelSource ?? this.source;
  }

  /** Remove and free only this renderer's entity objects; preserves camera/light/renderer. */
  private disposeEntityMeshes(): void {
    for (const child of [...this.scene.children]) {
      if (child.userData.renderType !== "entity") continue;
      this.scene.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry?.dispose();
          const mat = node.material as THREE.Material | THREE.Material[] | undefined;
          const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
          for (const m of mats) {
            // EntityRender creates a fresh THREE.Texture per render — must free it to avoid GPU leaks.
            const mm = m as THREE.MeshBasicMaterial;
            if (mm.map) mm.map.dispose();
            m.dispose();
          }
        }
      });
    }
  }

  async render(input: EntityInput | EntityInput[] | string): Promise<void> {
    if (this.attached) {
      // Attached path: clear only this type's prior meshes in the shared scene.
      // Do NOT call initScene() (scene/camera/renderer already shared from the host).
      // Do NOT add a light (CombinedRender adds one shared ambient light).
      // Do NOT call start() (host runs the rAF loop).
      this.disposeEntityMeshes();
    } else if (!this.initialized) {
      this.initScene();
      this.initialized = true;
      // Add ambient light without tagging renderType so it survives re-render clears.
      this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    } else {
      this.disposeEntityMeshes();
    }

    const inputs = (Array.isArray(input) ? input : [input]).map(normalizeInput);

    await Promise.all(
      inputs.map(async (entity) => {
        const resolved = await resolveEntityModel(entity.model, (name) =>
          loadJson<EntityModelJson>(
            this.modelSource,
            `/res/models/entities/${name}.json`,
            this.cache,
          ),
        );
        const image = await loadTextureImage(this.source, `entity/${entity.texture}`, this.cache);
        const texture = new THREE.Texture(image as unknown as HTMLImageElement);
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.needsUpdate = true;

        const obj = buildEntityModel(resolved, image.width, image.height, entity.textureScale ?? 1);
        obj.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            (node.material as THREE.MeshBasicMaterial).map = texture;
            (node.material as THREE.MeshBasicMaterial).needsUpdate = true;
          }
        });
        this.addToScene(obj);
      }),
    );

    if (!this.attached) this.start();
    this.dispatchRenderEvent();
  }

  override dispose(): void {
    this.disposeEntityMeshes();
    super.dispose();
  }
}
