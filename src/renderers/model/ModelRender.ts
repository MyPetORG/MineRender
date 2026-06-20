// src/renderers/model/ModelRender.ts
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType, DeepPartial } from "../../core/types";
import { McAssetCloudSource, normalizeName, type AssetSource } from "../../assets/source";
import { AssetCache } from "../../assets/cache";
import { loadModelJson, loadTextureImage } from "../../assets/loaders";
import type { ModelJson, ResolvedModel } from "../../formats/model";
import { elementsToGeometries } from "../../formats/elements";
import {
  createModelClient,
  type ModelWorkerClient,
  type DistributiveOmit,
} from "../../workers/client";
import { buildModelGroup, isPlaceholderMaterial } from "./geometry";
import {
  buildInstancedMesh,
  modelCacheKey,
  ModelInstanceCache,
  type Placement,
} from "./instanceCache";
import type { WorkerRequest } from "../../workers/protocol";

export interface ModelInput {
  model: string;
  type?: "block" | "item";
  offset?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  variant?: string;
}

/** Options extend DeepPartial<RenderOptions> so nested camera/canvas can be partially specified. */
export interface ModelRenderOptions extends DeepPartial<RenderOptions> {
  source?: AssetSource;
  useWorker?: boolean;
}

/** Port of v1 parseModelType (modelFunctions.js lines ~321-346). */
export function normalizeInput(input: string | ModelInput): ModelInput {
  const obj: ModelInput = typeof input === "string" ? { model: input } : { ...input };
  let name = normalizeName(obj.model);
  let type: "block" | "item" = obj.type ?? "block";
  if (name.startsWith("block/")) {
    type = "block";
    name = name.slice("block/".length);
  } else if (name.startsWith("item/")) {
    type = "item";
    name = name.slice("item/".length);
  }
  return { ...obj, model: name, type };
}

export class ModelRender extends Render {
  protected renderType: RenderType = "model";
  readonly useWorker: boolean;
  private readonly source: AssetSource;
  private readonly cache = new AssetCache();
  private readonly client: ModelWorkerClient;
  private readonly instances = new ModelInstanceCache();
  private initialized = false;

  constructor(options: ModelRenderOptions = {}, element?: HTMLElement) {
    super(
      options,
      { camera: { type: "perspective", x: 35, y: 25, z: 20, target: [0, 0, 0] } },
      element,
    );
    this.source = options.source ?? new McAssetCloudSource();
    this.useWorker = options.useWorker ?? true;
    this.client = createModelClient(this.useWorker);
  }

  /** Remove and free only this renderer's model objects; preserves camera/light/renderer. */
  private disposeModelMeshes(): void {
    for (const child of [...this.scene.children]) {
      if (child.userData.renderType !== "model") continue;
      this.scene.remove(child);
      const mesh = child as THREE.InstancedMesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const m of mats) {
        if (!isPlaceholderMaterial(m)) m.dispose();
      }
    }
    this.instances.clear();
  }

  async render(models: Array<string | ModelInput>): Promise<void> {
    if (!this.initialized) {
      this.initScene();
      this.initialized = true;
      // Add ambient light without tagging renderType so it survives re-render clears.
      this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    } else {
      this.disposeModelMeshes();
    }

    const inputs = models.map(normalizeInput);

    // Group placements per unique model+variant so repeated blocks share a mesh.
    const groups = new Map<string, { input: ModelInput; placements: Placement[] }>();
    for (const input of inputs) {
      const key = modelCacheKey(input.model, input.variant);
      const entry = groups.get(key) ?? { input, placements: [] };
      entry.placements.push({
        position: input.offset ?? [0, 0, 0],
        rotation: input.rotation,
        scale: input.scale,
      });
      groups.set(key, entry);
    }

    for (const [key, { input, placements }] of groups) {
      // Zero-placement guard: skip empty groups to avoid count-0 InstancedMesh warnings.
      if (placements.length === 0) continue;

      const resolved = await this.resolveModelFor(input);
      if (resolved.elements.length === 0) continue;

      const materials = await this.loadMaterials(resolved);
      const geometries = elementsToGeometries(resolved);
      const group = buildModelGroup(resolved, geometries, materials);

      // Bake group child meshes into one geometry + material array, then instance it.
      const merged = mergeGroupGeometry(group);
      const instanced = buildInstancedMesh(merged.geometry, merged.materials, placements);
      this.instances.set(key, instanced);
      this.addToScene(instanced);
    }

    this.start();
  }

  private async resolveModelFor(input: ModelInput): Promise<ResolvedModel> {
    const path = `${input.type}/${input.model}`;
    // Preload the full parent chain so the worker can resolve without I/O.
    const modelMap: Record<string, ModelJson> = {};
    const collect = async (name: string): Promise<void> => {
      const norm = normalizeName(name);
      if (modelMap[norm]) return;
      const json = await loadModelJson(this.source, norm, this.cache);
      modelMap[norm] = json;
      if (json.parent) await collect(json.parent);
    };
    await collect(path);

    const req: DistributiveOmit<WorkerRequest, "id"> = {
      kind: "resolveModel",
      name: normalizeName(path),
      models: modelMap,
    };
    const res = await this.client.send(req);
    if (!res.ok) throw new Error(`Model resolve failed: ${res.error}`);
    return res.result as ResolvedModel;
  }

  private async loadMaterials(resolved: ResolvedModel): Promise<Record<string, THREE.Material>> {
    const materials: Record<string, THREE.Material> = {};
    for (const [key, value] of Object.entries(resolved.textures)) {
      if (value.startsWith("#")) continue; // unresolved ref; resolveModel already deref'd faces
      const image = await loadTextureImage(this.source, value, this.cache);
      const texture = new THREE.Texture(image as unknown as HTMLImageElement);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.needsUpdate = true;
      materials[key] = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.5,
      });
    }
    return materials;
  }

  clearInstanceCache(): void {
    this.instances.clear();
  }

  override dispose(): void {
    this.disposeModelMeshes();
    this.client.dispose();
    super.dispose();
  }
}

interface MergedGeometry {
  geometry: THREE.BufferGeometry;
  materials: THREE.Material[];
}

/**
 * Merge a group of element meshes into a single geometry + material array.
 * Single-element path reuses the geometry directly (common block case).
 * Multi-element path uses BufferGeometryUtils.mergeGeometries with useGroups=true
 * to preserve per-element material groups (port of v1 mergeCubeMeshes).
 *
 * Placeholder materials are intentionally preserved in the array (not disposed);
 * callers must use isPlaceholderMaterial() checks in dispose paths.
 */
function mergeGroupGeometry(group: THREE.Group): MergedGeometry {
  const meshes = group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);

  if (meshes.length === 0) {
    // Return an empty geometry if there are no meshes.
    return { geometry: new THREE.BufferGeometry(), materials: [] };
  }

  if (meshes.length === 1) {
    // meshes.length === 1 guarantees meshes[0] is defined; non-null assertion is safe here.
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const mesh = meshes[0]!;
    mesh.updateMatrix();
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrix);
    // Account for the group's own position offset (e.g. center -8,-8,-8).
    if (group.position.lengthSq() > 0) {
      geo.translate(group.position.x, group.position.y, group.position.z);
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    return { geometry: geo, materials: mats };
  }

  // Multi-element: collect per-mesh cloned geometries and build a unified material array.
  // Each BoxGeometry has 6 face groups; we preserve them with useGroups=true so the
  // InstancedMesh can index into the combined material array correctly.
  const geoList: THREE.BufferGeometry[] = [];
  const allMaterials: THREE.Material[] = [];

  for (const mesh of meshes) {
    mesh.updateMatrix();
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrix);

    // Remap this mesh's material groups to the global material array offset.
    const meshMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const offset = allMaterials.length;

    // Shift material group indices by the current offset.
    for (const group of geo.groups) {
      group.materialIndex = (group.materialIndex ?? 0) + offset;
    }

    allMaterials.push(...meshMats);
    geoList.push(geo);
  }

  // Apply the group's position offset to each geometry before merging.
  if (group.position.lengthSq() > 0) {
    const { x, y, z } = group.position;
    for (const g of geoList) {
      g.translate(x, y, z);
    }
  }

  const merged = mergeGeometries(geoList, /* useGroups */ true);
  if (!merged) {
    // Fallback: return the first element if merge fails (geoList is non-empty here).
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return { geometry: geoList[0]!, materials: allMaterials };
  }

  return { geometry: merged, materials: allMaterials };
}
