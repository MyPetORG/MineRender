// test/renderers/skin/geometry.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { buildSkinGeometry } from "../../../src/renderers/skin/geometry";

describe("buildSkinGeometry", () => {
  it("creates a group with the six base parts plus their overlay layers", () => {
    const group = buildSkinGeometry(false);
    const names = group.children.map((c) => c.name).sort();
    expect(names).toEqual([
      "body",
      "bodyOverlay",
      "head",
      "headOverlay",
      "leftArm",
      "leftArmOverlay",
      "leftLeg",
      "leftLegOverlay",
      "rightArm",
      "rightArmOverlay",
      "rightLeg",
      "rightLegOverlay",
    ]);
  });

  it("each part mesh carries a uv attribute", () => {
    const group = buildSkinGeometry(false);
    for (const child of group.children) {
      const mesh = child as THREE.Mesh;
      expect(mesh.geometry.getAttribute("uv")).toBeDefined();
    }
  });

  it("legacy 64x32 builds six base parts + only the hat overlay (no left-limb/body overlays)", () => {
    const group = buildSkinGeometry(false, 32);
    const names = group.children.map((c) => c.name).sort();
    expect(names).toEqual([
      "body",
      "head",
      "headOverlay", // hat is the only second layer in the legacy layout
      "leftArm",
      "leftLeg",
      "rightArm",
      "rightLeg",
    ]);
  });
});
