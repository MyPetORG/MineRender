// test/renderers/gui/interaction.test.ts
import { describe, it, expect } from "vitest";
import { clientToGuiPixel } from "../../../src/renderers/gui/interaction";
import { slotAtPoint } from "../../../src/renderers/gui/container";

describe("clientToGuiPixel", () => {
  const spec = { rows: 6 };
  // body is 176 x (18+6*18=126). In a 352x252 canvas that is exactly 2x scale, centered (offset 0).
  const rect = { left: 0, top: 0, width: 352, height: 252 };

  it("maps the canvas center to the body center", () => {
    const p = clientToGuiPixel({ clientX: 176, clientY: 126, rect, spec });
    expect(p).toEqual({ x: 88, y: 63 });
  });
  it("round-trips a click over slot 0 to slot 0", () => {
    // slot 0 center in body px = (8+9, 18+9) = (17,27); at 2x, no offset → (34,54)
    const p = clientToGuiPixel({ clientX: 34, clientY: 54, rect, spec });
    expect(slotAtPoint(p.x, p.y, spec)).toBe(0);
  });
});
