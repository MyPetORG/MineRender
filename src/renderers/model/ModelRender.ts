// src/renderers/model/ModelRender.ts
import * as THREE from "three";
import { Render } from "../../core/Render";
import type { RenderOptions, RenderType, DeepPartial } from "../../core/types";
import { createTexture } from "../../core/texture";
import { McAssetCloudSource, normalizeName, type AssetSource } from "../../assets/source";
import { AssetCache } from "../../assets/cache";
import {
  loadBlockState,
  loadModelJson,
  loadTextureImage,
  loadTextureMeta,
} from "../../assets/loaders";
import type { ModelFace, ModelJson, ResolvedModel } from "../../formats/model";
import { isMultipart, resolveBlockStateVariant, resolveMultipart } from "../../formats/blockstate";
import { elementsToGeometries } from "../../formats/elements";
import {
  createModelClient,
  type ModelWorkerClient,
  type DistributiveOmit,
} from "../../workers/client";
import {
  applyShadedMaterials,
  biomeTint,
  buildModelGroup,
  isPlaceholderMaterial,
  mergeGroupGeometry,
  mergeParts,
  type MergedGeometry,
} from "./geometry";
import {
  buildInstancedMesh,
  modelCacheKey,
  ModelInstanceCache,
  placementMatrix,
  type Placement,
} from "./instanceCache";
import { makeFrameSequencer } from "./animation";
import type { WorkerRequest } from "../../workers/protocol";
import { buildEntityModel } from "../entity/geometry";
import type { ResolvedEntityModel } from "../../formats/entity";
import {
  getTileEntity,
  ensureTileEntities,
  dyeTint,
  type TileEntityDef,
  type TransformOp,
} from "./tileEntities";
import { jarSourceFor, resolveTileEntity } from "../../assets/jarTileEntity";
import { deriveBlockEntities } from "../../assets/deriveBlockEntities";
import { MC_VERSION } from "../../assets/source";

export interface ModelInput {
  model: string;
  type?: "block" | "item";
  offset?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  variant?: string;
  /** Apply this named item-display pose from the model's `display` block (e.g. "gui", "ground"). */
  display?: string;
  /**
   * Dye colour for a dyeable block entity (e.g. a banner or dyed shulker box). 26.2 stores colour as a
   * data component, not a separate block, so it's a render parameter here — a DyeColor name like "red".
   */
  color?: string;
}

/** One resolved part to render for a block: a model path + its blockstate rotation. */
interface BlockPart {
  modelPath: string;
  x: number;
  y: number;
  uvlock: boolean;
}

/** Options extend DeepPartial<RenderOptions> so nested camera/canvas can be partially specified. */
export interface ModelRenderOptions extends DeepPartial<RenderOptions> {
  source?: AssetSource;
  useWorker?: boolean;
  /**
   * Honour each model's `shade` flag: a `shade:false` element (torches, etc.) skips directional
   * face shading, matching vanilla. Default false — we shade everything, which makes thin
   * light-emitting models read as 3D (see the torch). Set true for strict vanilla shading.
   */
  respectShade?: boolean;
}

/**
 * Minecraft renders water/lava with a dedicated liquid renderer, not a model file (block/water has
 * no elements), so the normal path draws nothing. Substitute a synthetic full cube using the
 * animated *_still texture — water faces carry a tintindex so biomeTint() colours them blue. A
 * deliberate approximation: source-block only, no flow geometry or fluid level. Returns null for
 * non-liquids.
 */
export function liquidModel(modelPath: string): ResolvedModel | null {
  const n = modelPath.replace(/^.*:/, "").replace(/^block\//, "");
  const isWater = n === "water" || n.startsWith("water");
  const isLava = n === "lava" || n.startsWith("lava");
  if (!isWater && !isLava) return null;
  const texture = isWater ? "block/water_still" : "block/lava_still";
  const face: ModelFace = isWater ? { texture, tintindex: 0 } : { texture };
  return {
    textures: { all: texture },
    elements: [
      {
        from: [0, 0, 0],
        to: [16, 16, 16],
        faces: { down: face, up: face, north: face, south: face, east: face, west: face },
      },
    ],
  };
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

/**
 * Bake a blockstate rotation into a block geometry. `buildModelGroup` already centres
 * the 16³ model space on the origin, so we rotate about (0,0,0) — the block centre — and
 * the block stays in its cell (rotating about any other point would displace it).
 * Blockstate x/y are CLOCKWISE degrees; Three.js rotations are counter-clockwise
 * (right-handed), so the angle is negated.
 */
/**
 * True if every texel is fully opaque. Such textures render in the opaque pass (no
 * `transparent:true`), which avoids the depth-sorting "x-ray" where instanced opaque blocks
 * bleed far geometry through near walls. Returns false when pixels can't be inspected.
 */
function isFullyOpaque(image: ImageBitmap): boolean {
  if (typeof document === "undefined") return false;
  const cv = document.createElement("canvas");
  cv.width = image.width;
  cv.height = image.height;
  const ctx = cv.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(image as unknown as CanvasImageSource, 0, 0);
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  for (let k = 3; k < d.length; k += 4) if (d[k]! < 255) return false;
  return true;
}

function applyBlockRotation(geometry: THREE.BufferGeometry, xDeg: number, yDeg: number): void {
  if (!xDeg && !yDeg) return;
  if (xDeg) geometry.rotateX(THREE.MathUtils.degToRad(-xDeg));
  if (yDeg) geometry.rotateY(THREE.MathUtils.degToRad(-yDeg));
}

/**
 * uvlock: keep the texture world-aligned after the block rotation by RE-PROJECTING the UVs of
 * each horizontal (up/down) face from its post-rotation world XZ position, rather than rotating
 * the existing UVs. Re-projection (unlike a corner permutation) handles partial / non-square
 * faces — e.g. a stair tread is 16×8, which a permutation would stretch. Must run AFTER
 * applyBlockRotation (it reads the rotated position + normal attributes). The model space is
 * centred on the origin (−8..8), and faces map their texture across the block's footprint.
 *
 * Limitation: this assumes a face's texture maps 1:1 to the block footprint (true for vanilla
 * blocks/stairs). Only up/down faces are re-projected — that covers Y rotations (stairs, logs)
 * and the up/down swap of an X-flip; vertical faces stay upright and keep their model UVs.
 */
function applyUvLock(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  const nor = geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!pos || !nor || !uv) return;
  // Each face is 4 consecutive verts (BoxGeometry, possibly several merged elements).
  for (let i = 0; i + 4 <= pos.count; i += 4) {
    const ny = nor.getY(i);
    if (Math.abs(ny) < 0.9) continue; // only horizontal (up/down) faces
    const up = ny > 0;
    for (let k = 0; k < 4; k++) {
      const vi = i + k;
      const u = (pos.getX(vi) + 8) / 16;
      const w = (pos.getZ(vi) + 8) / 16;
      uv.setXY(vi, u, up ? 1 - w : w);
    }
  }
  uv.needsUpdate = true;
}

export class ModelRender extends Render {
  protected renderType: RenderType = "model";
  readonly useWorker: boolean;
  private readonly source: AssetSource;
  private readonly cache = new AssetCache();
  private readonly client: ModelWorkerClient;
  private readonly instances = new ModelInstanceCache();
  /** Placements per mesh key, kept so setVisibilityAt() can recompose an instance's matrix. */
  private readonly placementsByKey = new Map<string, Placement[]>();
  private readonly respectShade: boolean;
  private initialized = false;

  constructor(options: ModelRenderOptions = {}, element?: HTMLElement) {
    super(
      options,
      { camera: { type: "perspective", x: 35, y: 25, z: 20, target: [0, 0, 0] } },
      element,
    );
    this.source = options.source ?? new McAssetCloudSource();
    this.useWorker = options.useWorker ?? true;
    this.respectShade = options.respectShade ?? false;
    this.client = createModelClient(this.useWorker);
  }

  /** Remove and free only this renderer's model objects; preserves camera/light/renderer. */
  private disposeModelMeshes(): void {
    for (const child of [...this.scene.children]) {
      if (child.userData.renderType !== "model") continue;
      this.scene.remove(child);
      // Recurse: a normal block is a single top-level InstancedMesh, but a tile-entity block is a
      // Group of nested meshes, so walk every descendant. Each render builds fresh geometry and
      // textures (loadMaterials makes a new THREE.Texture per call), so disposing the map here frees
      // it without affecting a later render.
      child.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry?.dispose();
        const mat = node.material as THREE.Material | THREE.Material[] | undefined;
        const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
        for (const m of mats) {
          if (isPlaceholderMaterial(m)) continue;
          (m as THREE.MeshBasicMaterial).map?.dispose();
          m.dispose();
        }
      });
    }
    this.instances.clear();
    this.placementsByKey.clear();
    this.clearFrameUpdaters(); // drop animated-texture updaters for the cleared meshes
  }

  /**
   * Hide or show the block instance(s) at a world position (the `offset` passed to render()).
   * Port of v1's setVisibilityAt: hiding collapses the instance's matrix to zero scale; showing
   * recomposes its original transform. Useful for peeling away layers of a structure.
   */
  setVisibilityAt(x: number, y: number, z: number, visible: boolean): void {
    this.setVisibilityAtMulti([[x, y, z]], visible);
  }

  /** Hide or show every instance whose placement matches one of `positions`. */
  setVisibilityAtMulti(positions: Array<[number, number, number]>, visible: boolean): void {
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    const tmp = new THREE.Matrix4();
    for (const [key, placements] of this.placementsByKey) {
      const mesh = this.instances.get(key);
      if (!mesh) continue;
      let changed = false;
      placements.forEach((p, i) => {
        const match = positions.some(
          (q) => q[0] === p.position[0] && q[1] === p.position[1] && q[2] === p.position[2],
        );
        if (!match) return;
        mesh.setMatrixAt(i, visible ? placementMatrix(p, tmp) : hidden);
        changed = true;
      });
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  async render(models: Array<string | ModelInput>): Promise<void> {
    if (this.attached) {
      // Attached path: clear only this type's prior meshes in the shared scene.
      // Do NOT call initScene() (scene/camera/renderer already shared from the host).
      // Do NOT add a light (CombinedRender adds one shared ambient light).
      // Do NOT call start() (host runs the rAF loop).
      this.disposeModelMeshes();
    } else if (!this.initialized) {
      this.initScene();
      this.initialized = true;
      // Add ambient light without tagging renderType so it survives re-render clears.
      this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    } else {
      this.disposeModelMeshes();
    }

    const inputs = models.map(normalizeInput);

    // Bake any requested item-display poses (gui/ground/fixed/…) into offset/rotation/scale before
    // grouping, so each instance carries its posed transform.
    for (const input of inputs) {
      if (input.display) await this.applyDisplayTransform(input);
    }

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

    // The tile-entity registry's block list is derived from the jar — build it once before dispatch so
    // getTileEntity() can recognise block entities. If the jar is unreachable, the registry stays empty
    // and blocks fall through to the normal block-model path.
    if (groups.size > 0) {
      try {
        ensureTileEntities(await deriveBlockEntities(await jarSourceFor(MC_VERSION)));
      } catch {
        /* no tile entities recognised this run */
      }
    }

    for (const [key, { input, placements }] of groups) {
      // Zero-placement guard: skip empty groups to avoid count-0 InstancedMesh warnings.
      if (placements.length === 0) continue;

      const tileEntity = getTileEntity(input.model);
      if (input.type === "block" && tileEntity) {
        await this.buildTileEntity(tileEntity, placements, input.color);
        continue;
      }

      // Resolve the blockstate to one or more parts (a multipart block like a glass pane
      // or fence is a union of parts whose `when` conditions match). Each part becomes a
      // baked geometry; a part whose model 404s is skipped rather than aborting the render.
      const parts = await this.resolveParts(input);
      const partGeos: MergedGeometry[] = [];
      for (const part of parts) {
        const geo = await this.buildPartGeometry(part);
        if (geo) partGeos.push(geo);
      }
      if (partGeos.length === 0) continue;

      const combined = mergeParts(partGeos);
      const instanced = buildInstancedMesh(combined.geometry, combined.materials, placements);
      this.instances.set(key, instanced);
      this.placementsByKey.set(key, placements);
      this.addToScene(instanced);
    }

    if (!this.attached) this.start();
    this.dispatchRenderEvent({ models });
  }

  /**
   * Resolve a block's variant string to the list of parts to render, via its
   * `blockstates/<name>.json`: a single part for the `variants` form, the matched union
   * for `multipart`, or a literal `<type>/<model>` fallback when there is no blockstate
   * (items, non-vanilla, or local fixtures without blockstates).
   */
  private async resolveParts(input: ModelInput): Promise<BlockPart[]> {
    const fallback: BlockPart = {
      modelPath: `${input.type}/${input.model}`,
      x: 0,
      y: 0,
      uvlock: false,
    };
    if (input.type !== "block") return [fallback];
    try {
      const bs = await loadBlockState(this.source, input.model, this.cache);
      if (isMultipart(bs)) {
        return resolveMultipart(bs, input.variant ?? "").map((p) => ({
          modelPath: p.model,
          x: p.x,
          y: p.y,
          uvlock: p.uvlock,
        }));
      }
      const v = resolveBlockStateVariant(bs, input.variant ?? "");
      return [v ? { modelPath: v.model, x: v.x, y: v.y, uvlock: v.uvlock } : fallback];
    } catch {
      return [fallback];
    }
  }

  /**
   * Bake an item-display pose (input.display, e.g. "gui") into an input's offset/rotation/scale,
   * read from the resolved model's `display` block (v1 parity): translation adds to the offset,
   * rotation adds to the rotation, scale replaces it. No-op if the model defines no such pose.
   */
  private async applyDisplayTransform(input: ModelInput): Promise<void> {
    if (!input.display) return;
    let resolved: ResolvedModel;
    try {
      resolved = await this.resolveModelForPath(`${input.type}/${input.model}`);
    } catch {
      return;
    }
    const d = resolved.display?.[input.display];
    if (!d) return;
    if (d.translation) {
      const o = input.offset ?? [0, 0, 0];
      input.offset = [o[0] + d.translation[0], o[1] + d.translation[1], o[2] + d.translation[2]];
    }
    if (d.rotation) {
      const r = input.rotation ?? [0, 0, 0];
      input.rotation = [r[0] + d.rotation[0], r[1] + d.rotation[1], r[2] + d.rotation[2]];
    }
    if (d.scale) input.scale = [d.scale[0], d.scale[1], d.scale[2]];
  }

  /**
   * Render a tile-entity block (e.g. a chest) from its bundled entity model. These blocks have no
   * block-model geometry in vanilla, so we build the entity geometry directly and place one copy per
   * placement. Geometry is rebuilt per placement (tile entities are rare); the texture is shared.
   */
  private async buildTileEntity(
    def: TileEntityDef,
    placements: Placement[],
    color?: string,
  ): Promise<void> {
    // Geometry, transform AND (for derived-geometry entities) the texture come entirely from Mojang's
    // client.jar at runtime (def.source) — nothing is bundled. If the jar can't be reached, the entity
    // simply isn't drawn.
    let groups: ResolvedEntityModel["groups"] = [];
    let transformOps: TransformOp[] | undefined;
    let runtimeTexture: string | undefined;
    try {
      const jar = await jarSourceFor(MC_VERSION);
      const runtime = await resolveTileEntity(def.source, jar);
      groups = runtime.model.groups ?? [];
      // The extracted transform, or the def's generic one (the conduit centering) when the source
      // exposes no transform method.
      transformOps = runtime.transform.length ? runtime.transform : def.transform;
      runtimeTexture = runtime.texture;
    } catch (err) {
      console.warn(`[MineRender] runtime geometry for ${def.texture ?? "tile entity"} unavailable`, err);
      return;
    }
    // Texture: the explicit one, else the renderer's derived single texture. Dyeable entities (banners,
    // dyed shulker box) take colour as a render parameter (default "white"): "texture" mode appends the
    // colour to the path, "tint" mode dyes `tintCube`.
    const baseTexture = def.texture ?? runtimeTexture;
    if (!baseTexture) {
      console.warn(`[MineRender] no texture for tile entity`, def.source);
      return;
    }
    const texturePath = def.dye === "texture" ? `${baseTexture}_${color ?? "white"}` : baseTexture;
    const effectiveTint = def.dye === "tint" ? dyeTint(color ?? "white") : def.tint;
    const resolved: ResolvedEntityModel = { groups };
    const image = await loadTextureImage(this.source, texturePath, this.cache);
    const texture = createTexture(image);

    // The renderer transform (translate/scale/flip from the block-entity renderer's render()) seats
    // a model authored in centered model space into the 16-unit block cell. Composed in source order
    // (post-multiply, matching Minecraft's PoseStack); translate operands are already in 16-unit space.
    const transform = new THREE.Matrix4();
    if (transformOps) {
      const op = new THREE.Matrix4();
      for (const t of transformOps) {
        if (t[0] === "t") op.makeTranslation(t[1], t[2], t[3]);
        else if (t[0] === "s") op.makeScale(t[1], t[2], t[3]);
        else op.makeRotationY((t[1] * Math.PI) / 180);
        transform.multiply(op);
      }
    }

    for (const placement of placements) {
      const obj = buildEntityModel(resolved, image.width, image.height, 1);
      let cube = 0;
      obj.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          const mat = node.material as THREE.MeshBasicMaterial;
          mat.map = texture;
          // Most block entities are fully opaque, so ignore the texture's alpha entirely (the entity
          // default transparent+DoubleSide+alphaTest made semi-transparent shulker texels translucent
          // and cut holes in solid faces). Cutout entities (e.g. the conduit cage) keep alphaTest.
          mat.transparent = false;
          // Low threshold: discard only ~fully-transparent texels (shaping e.g. the shulker dome's
          // bevelled corners / conduit cage), keep semi-transparent ones and render them opaque.
          mat.alphaTest = def.cutout ? 0.1 : 0;
          // Flat (zero-depth) parts like the decorated pot's walls need both faces or they vanish
          // / leave black gaps when seen from behind.
          mat.side = def.doubleSide ? THREE.DoubleSide : THREE.FrontSide;
          // Per-cube dye tint (e.g. a banner's cloth, leaving the pole/crossbar neutral).
          if (effectiveTint !== undefined && cube === (def.tintCube ?? 0)) mat.color.setHex(effectiveTint);
          // Hide cubes the renderer doesn't draw for this variant (e.g. a wall banner's pole).
          if (def.skipCubes?.includes(cube)) node.visible = false;
          mat.needsUpdate = true;
          cube += 1;
        }
      });
      if (transformOps) obj.applyMatrix4(transform);
      const wrapper = new THREE.Group();
      wrapper.add(obj);
      const [px, py, pz] = placement.position;
      wrapper.position.set(px, py, pz);
      if (def.rotateY) wrapper.rotation.y = (def.rotateY * Math.PI) / 180;
      wrapper.userData.renderType = "model";
      this.addToScene(wrapper);
    }
  }

  /** Build one part's baked geometry (resolve model, rotate, uvlock). Null if it can't load. */
  private async buildPartGeometry(part: BlockPart): Promise<MergedGeometry | null> {
    let resolved: ResolvedModel | null = liquidModel(part.modelPath);
    if (!resolved) {
      try {
        resolved = await this.resolveModelForPath(part.modelPath);
      } catch (err) {
        console.warn(`[MineRender] skipping part ${part.modelPath}: ${String(err)}`);
        return null;
      }
    }
    // No elements → an item/generated model (a flat sprite: apple, stick, ingot, …).
    if (resolved.elements.length === 0) return this.buildItemSprite(resolved);

    const materials = await this.loadMaterials(resolved);
    const geometries = elementsToGeometries(resolved);
    // Biome tint (grass/leaves/water) for faces that declare a tintindex.
    const tint = biomeTint(part.modelPath);
    const group = buildModelGroup(resolved, geometries, materials, tint);
    const merged = mergeGroupGeometry(group);
    // Bake the blockstate rotation into the geometry (about the origin-centred block).
    applyBlockRotation(merged.geometry, part.x, part.y);
    if (part.uvlock) applyUvLock(merged.geometry);
    // Directional face shading from the final normals so blocks read as 3D (a fullbright material
    // otherwise renders every face identically — flattening thin shapes like torches). Done via
    // per-face material colour (portable to software WebGL) rather than vertex colours. With
    // respectShade, a model whose every element is shade:false (torches, …) is left fullbright,
    // matching vanilla.
    const unshaded =
      this.respectShade &&
      resolved.elements.length > 0 &&
      resolved.elements.every((e) => e.shade === false);
    return unshaded ? merged : applyShadedMaterials(merged);
  }

  /**
   * Build a flat textured plane for an element-less item model (item/generated). Renders the
   * layer textures (layer0, layer1, … e.g. potion overlays) as overlapping 16×16 quads facing
   * +z, centred on the origin. Null if the model declares no concrete layer texture.
   */
  private async buildItemSprite(resolved: ResolvedModel): Promise<MergedGeometry | null> {
    const layers = Object.keys(resolved.textures)
      .filter((k) => /^layer\d+$/.test(k))
      .sort();
    const parts: MergedGeometry[] = [];
    let depth = 0;
    for (const key of layers) {
      const value = resolved.textures[key];
      if (!value || value.startsWith("#")) continue;
      const image = await loadTextureImage(this.source, value, this.cache);
      const texture = createTexture(image);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      });
      const plane = new THREE.PlaneGeometry(16, 16);
      if (depth) plane.translate(0, 0, depth); // separate stacked layers to avoid z-fighting
      plane.clearGroups();
      plane.addGroup(0, plane.index?.count ?? 6, 0);
      parts.push({ geometry: plane, materials: [material] });
      depth += 0.1;
    }
    return parts.length ? mergeParts(parts) : null;
  }

  private async resolveModelForPath(path: string): Promise<ResolvedModel> {
    // Preload the full parent chain so the worker can resolve without I/O.
    const modelMap: Record<string, ModelJson> = {};
    const collect = async (name: string): Promise<void> => {
      const norm = normalizeName(name);
      if (norm.startsWith("builtin/")) return; // virtual marker, no model file to load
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

  /**
   * If a texture has an animation `.mcmeta` and is a vertical strip of frames, set it up to
   * show one frame at a time (via texture.repeat/offset) and register a frame-advance updater.
   */
  private async setupAnimation(
    texture: THREE.Texture,
    image: ImageBitmap,
    value: string,
  ): Promise<void> {
    const meta = await loadTextureMeta(this.source, value, this.cache);
    if (!meta?.animation || image.height <= image.width) return;
    const frameCount = Math.round(image.height / image.width);
    if (frameCount < 2) return;

    const anim = meta.animation;
    const defaultTime = anim.frametime ?? 1;
    const seq = (anim.frames ?? Array.from({ length: frameCount }, (_, i) => i)).map((f) =>
      typeof f === "number"
        ? { index: f, time: defaultTime }
        : { index: f.index, time: f.time ?? defaultTime },
    );

    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 1 / frameCount);
    // The texture is loaded flipped (imageOrientation:flipY), so frame f sits at this offset.
    const showFrame = (index: number) => {
      texture.offset.y = (frameCount - 1 - index) / frameCount;
      texture.needsUpdate = true;
    };

    const sequencer = makeFrameSequencer(seq);
    showFrame(sequencer.index());

    let last = -1;
    this.addFrameUpdater((now) => {
      if (last < 0) {
        last = now;
        return;
      }
      // Clamped inside the sequencer so a paused (off-screen) loop doesn't fast-forward on resume.
      const index = sequencer.advance(now - last);
      last = now;
      if (index !== null) showFrame(index);
    });
  }

  private async loadMaterials(resolved: ResolvedModel): Promise<Record<string, THREE.Material>> {
    // KEY CONTRACT: materials are keyed by the CONCRETE texture value (e.g. "block/stone"),
    // NOT the slot name (e.g. "all"). This matches face.textureRef in geometry.ts, which holds
    // the concrete value after resolveModel has dereferenced "#all" -> "block/stone".
    // Deduplicate so each concrete texture path loads only once.
    const materials: Record<string, THREE.Material> = {};
    for (const value of Object.values(resolved.textures)) {
      if (value.startsWith("#")) continue; // unresolved slot ref; faces use concrete values
      if (materials[value]) continue; // dedup: same concrete texture path
      const image = await loadTextureImage(this.source, value, this.cache);
      const texture = createTexture(image);
      await this.setupAnimation(texture, image, value);
      // Render everything in the OPAQUE pass. Cutout textures (leaves, glass, doors, torches)
      // use alphaTest to discard their transparent texels — a hard cutout, NOT `transparent:true`.
      // `transparent:true` puts a block in the depth-sorted blend pass, where instanced blocks
      // x-ray each other (you could see through a door/wall at some angles); alphaTest writes
      // depth normally so nothing x-rays.
      // FrontSide (backface culling) everywhere — Minecraft's behaviour. Opaque blocks render
      // in the opaque pass; cutout blocks (torch, leaves, glass, door) use alphaTest as a hard
      // cutout in the SAME opaque pass — NOT transparent:true, which would depth-sort them and
      // x-ray near geometry. DoubleSide is wrong here: a torch's 2px billboard planes would each
      // draw both faces, showing the torch doubled.
      // Water is rendered see-through (vanilla's translucent layer): blend it with depthWrite off
      // so blocks behind it show through. Its opaque texture would otherwise be a solid cube.
      // Stained/tinted glass declare `force_translucent` in the model (resolved.forceTranslucent):
      // blend the same way, but drive transparency from the texture's own alpha (no opacity dim) —
      // alphaTest:0.5 would otherwise punch holes in their semi-transparent texels and render the
      // rest opaque.
      const water = value.includes("water");
      const translucent = water || resolved.forceTranslucent === true;
      const opaque = isFullyOpaque(image) && !translucent;
      materials[value] = new THREE.MeshBasicMaterial({
        map: texture,
        ...(translucent
          ? { transparent: true, depthWrite: false, ...(water ? { opacity: 0.72 } : {}) }
          : opaque
            ? {}
            : { alphaTest: 0.5 }),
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
