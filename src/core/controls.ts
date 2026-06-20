import type { ControlsOptions } from "./types";

/**
 * Shape that OrbitControls (and any stub) must satisfy.
 * Typed structurally so unit tests can pass a plain object — no WebGL needed.
 */
export interface ControlsLike {
  enabled: boolean;
  enableZoom: boolean;
  enableRotate: boolean;
  enablePan: boolean;
}

/**
 * Maps MineRender {@link ControlsOptions} onto a Three.js OrbitControls instance
 * (or any object satisfying {@link ControlsLike}).
 */
export function applyControlsOptions(controls: ControlsLike, opts: ControlsOptions): void {
  controls.enabled = opts.enabled;
  controls.enableZoom = opts.zoom;
  controls.enableRotate = opts.rotate;
  controls.enablePan = opts.pan;
}
