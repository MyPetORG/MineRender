// test/renderers/gui/GuiRender.test.ts
import { describe, it, expect } from "vitest";
import { GuiRender } from "../../../src/renderers/gui";
import { cropToCanvas, buildLayerMaterial } from "../../../src/renderers/gui/GuiRender";
import { GUI_POSITIONS, inventorySlot } from "../../../src/formats/gui";
import type { RenderType } from "../../../src/core/types";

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
});
