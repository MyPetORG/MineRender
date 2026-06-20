import { describe, it, expect } from "vitest";
import { DEFAULT_OPTIONS, mergeOptions } from "../../src/core/options";

describe("mergeOptions", () => {
  it("deep-merges nested option objects", () => {
    const merged = mergeOptions(DEFAULT_OPTIONS, { camera: { x: 99 } });
    expect(merged.camera.x).toBe(99);
    expect(merged.camera.y).toBe(DEFAULT_OPTIONS.camera.y); // untouched
    expect(merged.controls.zoom).toBe(true);
  });
  it("does not mutate the defaults", () => {
    mergeOptions(DEFAULT_OPTIONS, { camera: { x: 1 } });
    expect(DEFAULT_OPTIONS.camera.x).toBe(20);
  });
});
