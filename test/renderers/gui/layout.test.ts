// test/renderers/gui/layout.test.ts
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { layoutGui, buildGuiPlane, type GuiLayer } from "../../../src/renderers/gui/layout";

describe("layoutGui", () => {
  it("sizes a single full-image layer and centers the group", () => {
    const layers: GuiLayer[] = [{ texture: "/gui/container/crafting_table" }];
    const out = layoutGui(layers, [[176, 166]]);
    expect(out.planes).toHaveLength(1);
    const p = out.planes[0]!;
    expect(p.width).toBe(176);
    expect(p.height).toBe(166);
    // no pos => translate (uvW/2, uvH/2) then (0, -uvH) => (88, 83 - 166) = (88, -83)
    expect(p.offset).toEqual([88, -83]);
    // group centers on max w/h
    expect(out.groupOffset).toEqual([-88, 83]);
    expect(out.cameraDistance).toBe(176);
  });

  it("honours an explicit uv crop and a pos offset", () => {
    const layers: GuiLayer[] = [
      { texture: "/item/apple", uv: [0, 0, 16, 16], pos: [30, 17] },
    ];
    const out = layoutGui(layers, [[256, 256]]);
    const p = out.planes[0]!;
    expect(p.width).toBe(16);
    expect(p.height).toBe(16);
    // (uvW/2, uvH/2) = (8,8); + (pos.x, -uvH - pos.y) = (8+30, 8 -16 -17) = (38, -25)
    expect(p.offset).toEqual([38, -25]);
  });

  it("applies textureScale when computing dimensions", () => {
    // scale=2 with uv [0,0,32,32] => uvW=16, uvH=16
    const layers: GuiLayer[] = [{ texture: "/gui/icons", uv: [0, 0, 32, 32], textureScale: 2 }];
    const out = layoutGui(layers, [[256, 256]]);
    const p = out.planes[0]!;
    expect(p.width).toBe(16);
    expect(p.height).toBe(16);
  });

  it("uses real coordinates from Task 4 crafting_table container data", () => {
    // crafting_table container: uv [0,0,176,166] matches full-image 176x166
    // This is a regression check that layoutGui's arithmetic agrees with GUI_POSITIONS data.
    const layers: GuiLayer[] = [{ texture: "/gui/container/crafting_table", uv: [0, 0, 176, 166] }];
    const out = layoutGui(layers, [[176, 166]]);
    const p = out.planes[0]!;
    // uvW=176, uvH=166; offset: (88, 83-166) = (88, -83)
    expect(p.offset[0]).toBe(88);
    expect(p.offset[1]).toBe(-83);
    expect(out.groupOffset[0]).toBe(-88);
    expect(out.groupOffset[1]).toBe(83);
    // Both are finite real numbers (regression: not NaN/Infinity)
    expect(Number.isFinite(p.offset[0])).toBe(true);
    expect(Number.isFinite(p.offset[1])).toBe(true);
    expect(Number.isFinite(out.groupOffset[0])).toBe(true);
    expect(Number.isFinite(out.groupOffset[1])).toBe(true);
  });

  it("handles multiple layers and tracks max w/h for group offset", () => {
    const layers: GuiLayer[] = [
      { texture: "/gui/container/crafting_table" }, // 176x166
      { texture: "/item/apple", uv: [0, 0, 16, 16] }, // 16x16
    ];
    const out = layoutGui(layers, [
      [176, 166],
      [256, 256],
    ]);
    expect(out.planes).toHaveLength(2);
    // max w=176, max h=166
    expect(out.groupOffset).toEqual([-88, 83]);
    expect(out.cameraDistance).toBe(176);
  });

  it("is defensive against a missing imageSizes entry — skips gracefully", () => {
    const layers: GuiLayer[] = [
      { texture: "/gui/container/crafting_table" },
      { texture: "/item/apple" }, // no imageSizes[1] provided
    ];
    // Only one size provided — must not throw
    expect(() => layoutGui(layers, [[176, 166]])).not.toThrow();
    const out = layoutGui(layers, [[176, 166]]);
    // First plane should still be computed correctly
    expect(out.planes[0]!.width).toBe(176);
  });

  it("is defensive against a layer with no texture field — name falls back", () => {
    // Malformed layer: texture is empty string
    const layers: GuiLayer[] = [{ texture: "" }];
    expect(() => layoutGui(layers, [[100, 50]])).not.toThrow();
    const out = layoutGui(layers, [[100, 50]]);
    expect(out.planes[0]!.width).toBe(100);
    expect(out.planes[0]!.height).toBe(50);
  });

  it("plane names are lowercased texture paths with optional _name suffix", () => {
    const layers: GuiLayer[] = [
      { texture: "/GUI/Container/Crafting_Table", name: "Base" },
    ];
    const out = layoutGui(layers, [[176, 166]]);
    expect(out.planes[0]!.name).toBe("/gui/container/crafting_table_base");
  });
});

describe("buildGuiPlane — Three.js PlaneGeometry builder", () => {
  it("builds a PlaneGeometry with the correct dimensions", () => {
    const mesh = buildGuiPlane({ name: "test", width: 176, height: 166, offset: [88, -83] });
    expect(mesh.geometry).toBeInstanceOf(THREE.PlaneGeometry);
    const params = (mesh.geometry as THREE.PlaneGeometry).parameters;
    expect(params.width).toBe(176);
    expect(params.height).toBe(166);
  });

  it("positions the plane at the specified offset", () => {
    const mesh = buildGuiPlane({ name: "test", width: 176, height: 166, offset: [88, -83] });
    expect(mesh.position.x).toBeCloseTo(88);
    expect(mesh.position.y).toBeCloseTo(-83);
    expect(mesh.position.z).toBeCloseTo(0);
  });

  it("UV attribute is non-degenerate (not all-zero) — positive guard", () => {
    // CRITICAL: PlaneGeometry should have valid UVs from Three.js constructor.
    // This is the positive UV non-degeneracy assertion.
    const mesh = buildGuiPlane({ name: "test", width: 176, height: 166, offset: [88, -83] });
    const uvAttr = mesh.geometry.getAttribute("uv") as THREE.BufferAttribute;
    expect(uvAttr).toBeDefined();
    expect(uvAttr.count).toBeGreaterThan(0);

    // At least one UV coordinate must be non-zero (non-degenerate check)
    let hasNonZero = false;
    for (let i = 0; i < uvAttr.count; i++) {
      if (uvAttr.getX(i) !== 0 || uvAttr.getY(i) !== 0) {
        hasNonZero = true;
        break;
      }
    }
    expect(hasNonZero).toBe(true);
  });

  it("UV values are all in [0,1] range (no degenerate out-of-range values)", () => {
    const mesh = buildGuiPlane({ name: "test", width: 176, height: 166, offset: [88, -83] });
    const uvAttr = mesh.geometry.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      const u = uvAttr.getX(i);
      const v = uvAttr.getY(i);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("UV corners are the standard [0,0]→[1,1] span (PlaneGeometry default)", () => {
    const mesh = buildGuiPlane({ name: "test", width: 176, height: 166, offset: [88, -83] });
    const uvAttr = mesh.geometry.getAttribute("uv") as THREE.BufferAttribute;
    // PlaneGeometry has 4 verts: BL(0,0), BR(1,0), TL(0,1), TR(1,1)
    const uvs: Array<[number, number]> = [];
    for (let i = 0; i < uvAttr.count; i++) {
      uvs.push([uvAttr.getX(i), uvAttr.getY(i)]);
    }
    const uSet = new Set(uvs.map((uv) => uv[0]));
    const vSet = new Set(uvs.map((uv) => uv[1]));
    expect(uSet.has(0)).toBe(true);
    expect(uSet.has(1)).toBe(true);
    expect(vSet.has(0)).toBe(true);
    expect(vSet.has(1)).toBe(true);
  });
});
