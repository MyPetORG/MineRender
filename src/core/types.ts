export type RenderType = "skin" | "model" | "entity" | "gui" | "combined";

export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [P in keyof T]?: DeepPartial<T[P]> }
    : T;

export interface CameraOptions {
  type: "perspective" | "orthographic";
  x: number;
  y: number;
  z: number;
  target: [number, number, number];
  /** Camera zoom factor (>1 = zoom in). Optional; defaults to 1. */
  zoom?: number;
}
export interface ControlsOptions {
  enabled: boolean;
  zoom: boolean;
  rotate: boolean;
  pan: boolean;
  /** Continuously orbit the camera around the target (the spinning showcase look). */
  autoRotate: boolean;
  /** Orbit speed when autoRotate is on (OrbitControls.autoRotateSpeed; default 2.0). */
  autoRotateSpeed: number;
}
export interface CanvasOptions {
  width?: number;
  height?: number;
}
export interface RenderOptions {
  camera: CameraOptions;
  controls: ControlsOptions;
  canvas: CanvasOptions;
  frameRateLimit: number;
  pauseHidden: boolean;
  showAxes: boolean;
  showGrid: boolean;
  enableStats: boolean;
  /**
   * Supersample anti-aliasing via an EffectComposer + SSAARenderPass (v1 parity). Off by default —
   * the renderer already uses MSAA (`antialias: true`); enable for the smoothest geometry edges at
   * the cost of rendering the scene several times per frame.
   */
  ssaa: boolean;
  /**
   * Cast a soft contact shadow under the content onto a ground plane. Off by default. Blocks keep
   * their fullbright material + baked face shading; a DirectionalLight + a transparent
   * ShadowMaterial ground plane (which only renders where shadow falls) add the shadow without
   * switching to lit materials. The ground and light auto-size to the content's bounds.
   */
  shadows: boolean;
}

/** Tagged onto every scene object so CombinedRender can manage by type. */
export interface MineRenderUserData {
  renderType: RenderType;
}
