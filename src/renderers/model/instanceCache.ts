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

export function buildInstancedMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  placements: Placement[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();

  placements.forEach((p, i) => {
    pos.set(p.position[0], p.position[1], p.position[2]);
    const r = p.rotation ?? [0, 0, 0];
    euler.set(r[0] * DEG2RAD, r[1] * DEG2RAD, r[2] * DEG2RAD);
    quat.setFromEuler(euler);
    const s = p.scale ?? [1, 1, 1];
    scale.set(s[0], s[1], s[2]);
    matrix.compose(pos, quat, scale);
    mesh.setMatrixAt(i, matrix);
  });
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
