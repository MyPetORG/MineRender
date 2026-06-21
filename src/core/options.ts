import type { DeepPartial, RenderOptions } from "./types";

export const DEFAULT_OPTIONS: RenderOptions = {
  camera: { type: "perspective", x: 20, y: 35, z: 20, target: [0, 0, 0] },
  controls: {
    enabled: true,
    zoom: true,
    rotate: true,
    pan: true,
    autoRotate: false,
    autoRotateSpeed: 2.0,
  },
  canvas: { width: undefined, height: undefined },
  frameRateLimit: -1,
  pauseHidden: true,
  showAxes: false,
  showGrid: false,
  enableStats: false,
  ssaa: false,
  shadows: false,
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function mergeOptions<T extends object>(...sources: Array<DeepPartial<T> | undefined>): T {
  const out: Record<string, unknown> = {};
  for (const src of sources) {
    if (!src) continue;
    for (const [key, value] of Object.entries(src)) {
      const prev = out[key];
      out[key] =
        isPlainObject(value) && isPlainObject(prev)
          ? mergeOptions(prev as object, value as object)
          : isPlainObject(value)
            ? mergeOptions({}, value as object)
            : value;
    }
  }
  return out as T;
}
