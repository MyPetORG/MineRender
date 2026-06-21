// src/renderers/model/geometry.ts
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ResolvedModel } from "../../formats/model";
import type { ElementGeometry, FaceDir } from "../../formats/elements";
import { scaleUv } from "../../formats/uv";

// BoxGeometry material/face order is +x,-x,+y,-y,+z,-z.
// v1 mapped that to MC dirs as east,west,up,down,south,north (index.js line 43).
const FACE_ORDER: FaceDir[] = ["east", "west", "up", "down", "south", "north"];

// Per-face texture rotation (model `rotation`: 0/90/180/270, clockwise). The four box-face
// verts carry texture corners [TL, TR, BL, BR]; each entry says which r=0 corner that vert
// gets after rotating the texture by step×90° clockwise. Indices into [TL=0,TR=1,BL=2,BR=3].
const FACE_ROT_PERM: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 1, 2, 3], // 0°
  [2, 0, 3, 1], // 90° CW
  [3, 2, 1, 0], // 180°
  [1, 3, 0, 2], // 270° CW
];

/** Normalize each face UV (0..16) to 0..1, apply face.rotation, write into the box uv attribute. */
export function applyFaceUv(box: THREE.BoxGeometry, geo: ElementGeometry): void {
  const uvAttr = box.getAttribute("uv") as THREE.BufferAttribute;
  FACE_ORDER.forEach((dir, faceIndex) => {
    const face = geo.faces.find((f) => f.dir === dir);
    const base = faceIndex * 4;
    if (!face) {
      uvAttr.setXY(base + 0, 0, 0);
      uvAttr.setXY(base + 1, 0, 0);
      uvAttr.setXY(base + 2, 0, 0);
      uvAttr.setXY(base + 3, 0, 0);
      return;
    }
    const [u0, v0, u1, v1] = scaleUv(
      { x: face.uv[0], y: face.uv[1], w: face.uv[2] - face.uv[0], h: face.uv[3] - face.uv[1] },
      16,
      16,
    );
    // r=0 corners in vert order [TL, TR, BL, BR].
    const corners: ReadonlyArray<readonly [number, number]> = [
      [u0, 1 - v0],
      [u1, 1 - v0],
      [u0, 1 - v1],
      [u1, 1 - v1],
    ];
    const perm = FACE_ROT_PERM[(((face.rotation / 90) % 4) + 4) % 4] ?? FACE_ROT_PERM[0]!;
    for (let i = 0; i < 4; i++) {
      const c = corners[perm[i]!]!;
      uvAttr.setXY(base + i, c[0], c[1]);
    }
  });
  uvAttr.needsUpdate = true;
}

/**
 * Minecraft-style directional face-shading multiplier from a face's FINAL (post-rotation) normal:
 * top 1.0, bottom 0.5, north/south 0.8, east/west 0.6 (the vanilla `FaceBakery` constants). Without
 * it a fullbright material shades every face identically, so a thin shape like a torch's 2×2 column
 * reads as a flat 2D cutout (adjacent faces have no brightness difference to reveal the edge).
 * Applied to ALL faces (we intentionally ignore the model's `shade:false`, e.g. on torches, so
 * light-emitting blocks still read as 3D). Used to tint per-face materials — see applyShadedMaterials.
 */
function faceBrightness(nx: number, ny: number, nz: number): number {
  if (ny >= 0.5) return 1.0; // up
  if (ny <= -0.5) return 0.5; // down
  if (Math.abs(nx) >= Math.abs(nz)) return 0.6; // east/west
  return 0.8; // north/south
}

// Shared singleton for faces a model leaves undefined (BoxGeometry always has 6 faces, but a
// model may define fewer — e.g. a torch's crossed planes define only 2 faces each). It must be
// fully inert: colorWrite:false (draws nothing) AND depthWrite:false. Without depthWrite:false
// an opacity-0 face still writes the depth buffer and occludes real geometry behind it — which
// flattens models like the torch, whose center box would otherwise carve into the cross planes.
// Never dispose(); use isPlaceholderMaterial() to skip it.
const PLACEHOLDER = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  colorWrite: false,
  depthWrite: false,
});

export function isPlaceholderMaterial(m: THREE.Material): boolean {
  return m === PLACEHOLDER;
}

/**
 * Default biome tint for a block whose model uses `tintindex` (grass, leaves, water…).
 * Minecraft picks these per-biome from a colormap; v1 used fixed defaults — we do the same
 * (plains/default values). Returns an 0xRRGGBB colour, or null for untinted blocks.
 */
export function biomeTint(name: string): number | null {
  const n = name.replace(/^block\//, "");
  if (n.includes("leaves")) {
    if (n.includes("birch")) return 0x80a755;
    if (n.includes("spruce")) return 0x619961;
    return 0x77ab2f; // default foliage
  }
  if (/grass|fern|sugar_cane|tall_grass|vine|pink_petals/.test(n)) return 0x91bd59; // plains grass
  if (n === "water" || n.startsWith("water")) return 0x3f76e4;
  if (n.includes("lily_pad")) return 0x208030;
  return null;
}

/** Get a colour-multiplied clone of a base material (cached per base+colour) for tinted faces. */
function tintedMaterial(
  base: THREE.Material,
  tint: number,
  cache: Map<string, THREE.Material>,
): THREE.Material {
  const key = `${base.uuid}#${tint}`;
  let m = cache.get(key);
  if (!m) {
    m = (base as THREE.MeshBasicMaterial).clone();
    (m as THREE.MeshBasicMaterial).color.setHex(tint);
    cache.set(key, m);
  }
  return m;
}

export function buildElementMesh(
  geo: ElementGeometry,
  materials: Record<string, THREE.Material>,
  tint: number | null = null,
  tintCache: Map<string, THREE.Material> = new Map(),
): THREE.Mesh {
  const box = new THREE.BoxGeometry(geo.size[0], geo.size[1], geo.size[2]);
  applyFaceUv(box, geo);

  const faceMaterials: THREE.Material[] = FACE_ORDER.map((dir) => {
    const face = geo.faces.find((f) => f.dir === dir);
    if (!face) return PLACEHOLDER;
    const base = materials[face.textureRef] ?? PLACEHOLDER;
    if (face.tinted && tint !== null && base !== PLACEHOLDER) {
      return tintedMaterial(base, tint, tintCache);
    }
    return base;
  });

  const mesh = new THREE.Mesh(box, faceMaterials);
  mesh.position.set(geo.center[0], geo.center[1], geo.center[2]);

  if (geo.rotation) {
    // Port of v1 rotateAboutPoint (index.js lines ~1082-1088).
    const point = new THREE.Vector3(...geo.rotation.origin);
    const axis = new THREE.Vector3(
      geo.rotation.axis === "x" ? 1 : 0,
      geo.rotation.axis === "y" ? 1 : 0,
      geo.rotation.axis === "z" ? 1 : 0,
    );
    const theta = geo.rotation.angle * (Math.PI / 180);
    mesh.position.sub(point);
    mesh.position.applyAxisAngle(axis, theta);
    mesh.position.add(point);
    mesh.rotateOnAxis(axis, theta);
  }

  return mesh;
}

export function buildModelGroup(
  _resolved: ResolvedModel,
  geometries: ElementGeometry[],
  materials: Record<string, THREE.Material>,
  tint: number | null = null,
): THREE.Group {
  const tintCache = new Map<string, THREE.Material>();
  const group = new THREE.Group();
  for (const geo of geometries) {
    group.add(buildElementMesh(geo, materials, tint, tintCache));
  }
  // v1 centers the 16³ model space on the origin.
  group.position.set(-8, -8, -8);
  return group;
}

export interface MergedGeometry {
  geometry: THREE.BufferGeometry;
  materials: THREE.Material[];
}

/**
 * Merge geometries while PRESERVING each input's per-face material groups.
 *
 * `mergeGeometries(list, true)` is unusable here: it adds exactly ONE group per input geometry
 * (materialIndex = the input's array index) and discards each BoxGeometry's six internal
 * face-groups. With per-face materials that collapses every element to a single material —
 * e.g. a torch's three elements each render with one material, so two of three become the
 * invisible placeholder and the model degenerates to a single flat plane.
 *
 * Instead we merge WITHOUT groups (plain attribute concatenation) and rebuild the groups by
 * hand, offsetting each input's group starts by the running index count. Inputs must already
 * carry globally-correct `materialIndex` values on their groups.
 */
function mergeGeometriesPreservingGroups(
  geoList: THREE.BufferGeometry[],
): THREE.BufferGeometry | null {
  const merged = mergeGeometries(geoList, /* useGroups */ false);
  if (!merged) return null;
  merged.clearGroups();
  let offset = 0;
  for (const geo of geoList) {
    for (const grp of geo.groups) {
      merged.addGroup(offset + grp.start, grp.count, grp.materialIndex ?? 0);
    }
    offset += geo.index ? geo.index.count : (geo.getAttribute("position")?.count ?? 0);
  }
  return merged;
}

/**
 * Apply directional face shading via per-face MATERIAL colour. Portable: a material colour is a
 * shader uniform, so it renders in every WebGL backend — unlike a vertex-colour attribute, which
 * software WebGL (SwiftShader / headless Chromium, some blocklisted GPUs) silently ignores, leaving
 * blocks fullbright and flat.
 *
 * For each geometry group, read its final face normal and point it at a brightness-scaled clone of
 * its base material, deduplicated per (base material, brightness). Placeholder faces and full-bright
 * (1.0) up-faces keep their original material. Base materials left unused by the remap are disposed
 * so we don't leak them. Mutates `geometry`'s group materialIndices and returns a new material array.
 */
export function applyShadedMaterials(merged: MergedGeometry): MergedGeometry {
  const { geometry, materials } = merged;
  const nor = geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
  if (!nor) return merged;
  const out: THREE.Material[] = [];
  const cache = new Map<string, number>();
  for (const grp of geometry.groups) {
    const vi = geometry.index ? geometry.index.getX(grp.start) : grp.start;
    const b = faceBrightness(nor.getX(vi), nor.getY(vi), nor.getZ(vi));
    const baseIndex = grp.materialIndex ?? 0;
    const key = `${baseIndex}:${b}`;
    let idx = cache.get(key);
    if (idx === undefined) {
      const base = materials[baseIndex];
      let mat: THREE.Material = base ?? PLACEHOLDER;
      if (base && !isPlaceholderMaterial(base) && b !== 1) {
        const clone = (base as THREE.MeshBasicMaterial).clone();
        clone.color.multiplyScalar(b);
        mat = clone;
      }
      idx = out.length;
      out.push(mat);
      cache.set(key, idx);
    }
    grp.materialIndex = idx;
  }
  // Dispose original materials that were fully replaced by shaded clones (avoid leaks).
  for (const m of materials) {
    if (m && !isPlaceholderMaterial(m) && !out.includes(m)) m.dispose();
  }
  return { geometry, materials: out };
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
export function mergeGroupGeometry(group: THREE.Group): MergedGeometry {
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
    for (const grp of geo.groups) {
      grp.materialIndex = (grp.materialIndex ?? 0) + offset;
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

  const merged = mergeGeometriesPreservingGroups(geoList);
  if (!merged) {
    // Fallback: return the first element if merge fails (geoList is non-empty here).
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return { geometry: geoList[0]!, materials: allMaterials };
  }

  return { geometry: merged, materials: allMaterials };
}

/**
 * Combine several already-merged part geometries (e.g. the matched parts of a multipart
 * blockstate — a glass pane's post + sides) into one geometry + material array, remapping
 * each part's material-group indices into the combined material array.
 */
export function mergeParts(parts: MergedGeometry[]): MergedGeometry {
  const valid = parts.filter((p) => (p.geometry.getAttribute("position")?.count ?? 0) > 0);
  if (valid.length === 0) return { geometry: new THREE.BufferGeometry(), materials: [] };
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  if (valid.length === 1) return valid[0]!;

  const geoList: THREE.BufferGeometry[] = [];
  const allMaterials: THREE.Material[] = [];
  for (const part of valid) {
    const offset = allMaterials.length;
    for (const grp of part.geometry.groups) {
      grp.materialIndex = (grp.materialIndex ?? 0) + offset;
    }
    allMaterials.push(...part.materials);
    geoList.push(part.geometry);
  }
  const merged = mergeGeometriesPreservingGroups(geoList);
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  return merged ? { geometry: merged, materials: allMaterials } : valid[0]!;
}
