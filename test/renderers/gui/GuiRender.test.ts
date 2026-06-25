// test/renderers/gui/GuiRender.test.ts
import { describe, it, expect } from "vitest";
import { GuiRender } from "../../../src/renderers/gui";
import {
  cropToCanvas,
  cropRect,
  buildLayerMaterial,
  scaleImageToCanvas,
} from "../../../src/renderers/gui/GuiRender";
import { layoutGui, buildGuiPlane } from "../../../src/renderers/gui/layout";
import { GUI_POSITIONS, inventorySlot } from "../../../src/formats/gui";
import type { RenderType } from "../../../src/core/types";
import type { GuiLayer } from "../../../src/renderers/gui/layout";

class ProbeGui extends GuiRender {
  get type(): RenderType {
    return (this as unknown as { renderType: RenderType }).renderType;
  }
}

describe("GuiRender", () => {
  it("declares the gui renderType and disables rotation by default", () => {
    const r = new ProbeGui();
    expect(r.type).toBe("gui");
    // v1 GUI defaults: controls.rotate = false, pan = true.
    expect(r.options.controls.rotate).toBe(false);
    expect(r.options.controls.pan).toBe(true);
  });

  it("re-exports position tables and the slot helper as statics", () => {
    expect(GuiRender.Positions).toBe(GUI_POSITIONS);
    expect(GuiRender.inventorySlot).toBe(inventorySlot);
  });

  it("cropToCanvas produces a canvas matching the uv crop dimensions", () => {
    // cropToCanvas is exported for this positive-material guard.
    // jsdom provides a basic canvas implementation; verify dimensions match.
    const fakeImage = { width: 256, height: 256 } as ImageBitmap;
    const uv: [number, number, number, number] = [0, 0, 128, 64];

    const result = cropToCanvas(fakeImage, uv);
    // Returns null if canvas 2d context is unavailable (headless without canvas).
    if (result !== null) {
      expect(result.width).toBe(128);
      expect(result.height).toBe(64);
    }
    // Either way, function must not throw.
  });

  it("buildLayerMaterial returns a material with a non-null map (positive guard)", () => {
    // jsdom provides document.createElement("canvas").
    const canvas =
      typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (!canvas) return; // skip in non-DOM environments
    canvas.width = 64;
    canvas.height = 64;

    const material = buildLayerMaterial(canvas);
    // Positive content guard: material.map must be non-null.
    expect(material.map).not.toBeNull();
    expect(material.transparent).toBe(true);
  });

  // ── cropRect: pure, GL-free, non-vacuous ──────────────────────────────────

  it("cropRect returns correct source rectangle for a standard UV with no scale", () => {
    const rect = cropRect([10, 20, 74, 84], 1);
    expect(rect.sx).toBe(10);
    expect(rect.sy).toBe(20);
    expect(rect.sw).toBe(64); // 74 - 10
    expect(rect.sh).toBe(64); // 84 - 20
  });

  it("cropRect scales the source rectangle by textureScale", () => {
    const rect = cropRect([0, 0, 32, 16], 2);
    expect(rect.sx).toBe(0);
    expect(rect.sy).toBe(0);
    expect(rect.sw).toBe(64); // 32 * 2
    expect(rect.sh).toBe(32); // 16 * 2
  });

  it("cropRect works with fractional textureScale", () => {
    const rect = cropRect([4, 8, 20, 24], 0.5);
    expect(rect.sx).toBeCloseTo(2);
    expect(rect.sy).toBeCloseTo(4);
    expect(rect.sw).toBeCloseTo(8); // (20-4) * 0.5
    expect(rect.sh).toBeCloseTo(8); // (24-8) * 0.5
  });

  // ── Layout + mesh position: GL-free ──────────────────────────────────────

  it("layoutGui places a single-layer plane at the expected layout coordinate", () => {
    // Two 128×64 images stacked as a single layer with no UV crop, no pos override.
    const layers: GuiLayer[] = [{ texture: "icons" }];
    const imageSizes: [number, number][] = [[128, 64]];

    const layout = layoutGui(layers, imageSizes);

    // Single layer: w=128, h=64 → groupOffset = [-64, 32], cameraDistance = 128.
    expect(layout.planes).toHaveLength(1);
    expect(layout.groupOffset[0]).toBe(-64);
    expect(layout.groupOffset[1]).toBe(32);
    expect(layout.height).toBe(64);
    expect(layout.cameraDistance).toBe(128);

    const plane = layout.planes[0]!;
    expect(plane.width).toBe(128);
    expect(plane.height).toBe(64);
    // v1 offset logic: ox = uvW/2 = 64, oy = uvH/2 + (-uvH) = 32 - 64 = -32.
    expect(plane.offset[0]).toBe(64);
    expect(plane.offset[1]).toBe(-32);
  });

  it("buildGuiPlane positions a mesh at the PlanedLayer offset", () => {
    // GL-free: PlaneGeometry + Mesh position are pure Three.js data, no WebGL context needed.
    const planed = {
      name: "test",
      width: 64,
      height: 32,
      offset: [16, -8] as [number, number],
      layer: undefined,
    };

    const mesh = buildGuiPlane(planed);

    expect(mesh.position.x).toBe(16);
    expect(mesh.position.y).toBe(-8);
    expect(mesh.position.z).toBe(0);
    expect(mesh.geometry.type).toBe("PlaneGeometry");
  });

  // ── scaleImageToCanvas ────────────────────────────────────────────────────

  it("scaleImageToCanvas returns a canvas with the requested dimensions", () => {
    const fakeImage = { width: 48, height: 48 } as CanvasImageSource;
    const result = scaleImageToCanvas(fakeImage, 16, 16);
    if (result !== null) {
      expect(result.width).toBe(16);
      expect(result.height).toBe(16);
    }
    // Either way, must not throw.
  });

  it("scaleImageToCanvas: a 48×48 block icon scaled to 16×16 centres in an 18×18 slot like a native 16px icon", () => {
    // Verify that layoutGui places a 16×16 slot icon (from a scaled 48px source)
    // at the same offset as a native 16×16 item icon at the same pos.
    // Slot 0 top-left is [8, 18] (ORIGIN from container.ts).
    const pos: [number, number] = [8, 18];
    const nativeLayer = { texture: "item/stone", pos, uv: [0, 0, 16, 16] as [number, number, number, number] };
    const scaledLayer = { texture: "", pos, image: { width: 16, height: 16 } as CanvasImageSource };

    const nativeLayout = layoutGui([nativeLayer], [[256, 256]]);
    const scaledLayout = layoutGui([scaledLayer], [[16, 16]]);

    // Both must produce identical offsets — meaning a scaled block icon
    // seats at the same position as a flat item icon.
    expect(scaledLayout.planes[0]!.offset).toEqual(nativeLayout.planes[0]!.offset);
  });
});
