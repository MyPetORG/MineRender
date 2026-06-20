// src/renderers/model/geometry.ts
import * as THREE from "three";
import type { ResolvedModel } from "../../formats/model";
import type { ElementGeometry, FaceDir } from "../../formats/elements";
import { scaleUv } from "../../formats/uv";

// BoxGeometry material/face order is +x,-x,+y,-y,+z,-z.
// v1 mapped that to MC dirs as east,west,up,down,south,north (index.js line 43).
const FACE_ORDER: FaceDir[] = ["east", "west", "up", "down", "south", "north"];

/** Normalize each face UV (0..16) to 0..1 and write into the box uv attribute. */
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
    // TODO: face.rotation (0/90/180/270) is not yet applied — affects logs/some slabs. Follow-up.
    uvAttr.setXY(base + 0, u0, 1 - v0);
    uvAttr.setXY(base + 1, u1, 1 - v0);
    uvAttr.setXY(base + 2, u0, 1 - v1);
    uvAttr.setXY(base + 3, u1, 1 - v1);
  });
  uvAttr.needsUpdate = true;
}

// Shared singleton — never dispose(); use isPlaceholderMaterial() to skip it.
const PLACEHOLDER = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 });

export function isPlaceholderMaterial(m: THREE.Material): boolean {
  return m === PLACEHOLDER;
}

export function buildElementMesh(
  geo: ElementGeometry,
  materials: Record<string, THREE.Material>,
): THREE.Mesh {
  const box = new THREE.BoxGeometry(geo.size[0], geo.size[1], geo.size[2]);
  applyFaceUv(box, geo);

  const faceMaterials: THREE.Material[] = FACE_ORDER.map((dir) => {
    const face = geo.faces.find((f) => f.dir === dir);
    if (!face) return PLACEHOLDER;
    return materials[face.textureRef] ?? PLACEHOLDER;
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
): THREE.Group {
  const group = new THREE.Group();
  for (const geo of geometries) {
    group.add(buildElementMesh(geo, materials));
  }
  // v1 centers the 16³ model space on the origin.
  group.position.set(-8, -8, -8);
  return group;
}
