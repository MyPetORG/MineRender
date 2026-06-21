// src/renderers/model/instanceCache.ts
import * as THREE from "three";

export interface Placement {
  position: [number, number, number];
  /** Euler rotation in degrees. */
  rotation?: [number, number, number];
  scale?: [number, number, number];
}

/** Port of v1 modelCacheKey (modelFunctions.js line ~280), keyed by model + variant. */
export function modelCacheKey(model: string, variant?: string): string {
  return `${model}__${variant ?? "default"}`;
}

const DEG2RAD = Math.PI / 180;
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

/**
 * Compose an instance transform matrix from a placement (position + optional Euler-degree rotation
 * + scale). Shared by buildInstancedMesh and ModelRender.setVisibilityAt (which recomposes the
 * original matrix when un-hiding an instance). Reuses module temporaries — single-threaded only.
 */
export function placementMatrix(
  p: Placement,
  out: THREE.Matrix4 = new THREE.Matrix4(),
): THREE.Matrix4 {
  _pos.set(p.position[0], p.position[1], p.position[2]);
  const r = p.rotation ?? [0, 0, 0];
  _euler.set(r[0] * DEG2RAD, r[1] * DEG2RAD, r[2] * DEG2RAD);
  _quat.setFromEuler(_euler);
  const s = p.scale ?? [1, 1, 1];
  _scale.set(s[0], s[1], s[2]);
  return out.compose(_pos, _quat, _scale);
}

export function buildInstancedMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  placements: Placement[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const matrix = new THREE.Matrix4();
  placements.forEach((p, i) => mesh.setMatrixAt(i, placementMatrix(p, matrix)));
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

export class ModelInstanceCache {
  private readonly entries = new Map<string, THREE.InstancedMesh>();
  has(key: string): boolean {
    return this.entries.has(key);
  }
  get(key: string): THREE.InstancedMesh | undefined {
    return this.entries.get(key);
  }
  set(key: string, mesh: THREE.InstancedMesh): void {
    this.entries.set(key, mesh);
  }
  clear(): void {
    this.entries.clear();
  }
}
