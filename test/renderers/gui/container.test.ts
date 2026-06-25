import { describe, it, expect } from "vitest";
import { slotCount, slotRect, slotAtPoint, containerMetrics, containerBackgroundLayer, containerItemLayers, regionPixelRect } from "../../../src/renderers/gui/container";

describe("slotCount", () => {
  it("is 9 * rows", () => {
    expect(slotCount({ rows: 1 })).toBe(9);
    expect(slotCount({ rows: 6 })).toBe(54);
    expect(slotCount({ rows: 3 })).toBe(27);
  });
});

describe("slotRect", () => {
  it("places slot 0 at top_origin with an 18x18 cell", () => {
    expect(slotRect(0, { rows: 6 })).toEqual({ x: 8, y: 18, w: 18, h: 18 });
  });
  it("advances columns then rows by item_offset", () => {
    expect(slotRect(1, { rows: 6 })).toEqual({ x: 8 + 18, y: 18, w: 18, h: 18 });
    expect(slotRect(9, { rows: 6 })).toEqual({ x: 8, y: 18 + 18, w: 18, h: 18 });
    expect(slotRect(10, { rows: 6 })).toEqual({ x: 8 + 18, y: 18 + 18, w: 18, h: 18 });
  });
});

describe("slotAtPoint", () => {
  it("maps a point inside slot 10's cell back to index 10", () => {
    expect(slotAtPoint(8 + 18 + 5, 18 + 18 + 5, { rows: 6 })).toBe(10);
  });
  it("returns null above the grid, in the gutter, and past the last row", () => {
    expect(slotAtPoint(8 + 5, 5, { rows: 6 })).toBeNull();      // above first row
    expect(slotAtPoint(0, 18 + 5, { rows: 6 })).toBeNull();     // left of column 0 (x<8)
    expect(slotAtPoint(8 + 5, 18 + 6 * 18 + 1, { rows: 6 })).toBeNull(); // below last row
  });
});

describe("containerMetrics", () => {
  it("sizes the body as title bar (18) + rows*18, width 176", () => {
    // body height = top_origin.y (header) + rows * item_offset.y
    expect(containerMetrics({ rows: 6 })).toEqual({ width: 176, height: 18 + 6 * 18, cols: 9, rows: 6 });
    expect(containerMetrics({ rows: 3 })).toEqual({ width: 176, height: 18 + 3 * 18, cols: 9, rows: 3 });
  });
});

describe("containerBackgroundLayer", () => {
  it("crops generic_54 to the container body height for the row count", () => {
    const bg = containerBackgroundLayer({ rows: 3 });
    expect(bg.texture).toBe("gui/container/generic_54");
    expect(bg.uv).toEqual([0, 0, 176, 18 + 3 * 18]); // width 176, body height
    expect(bg.name).toBe("background");
  });
});

describe("containerItemLayers", () => {
  it("emits one item/* layer per occupied slot at the slot's top-left", () => {
    const layers = containerItemLayers({ rows: 6 }, new Map([[10, { material: "NAME_TAG" }]]));
    expect(layers).toHaveLength(1);
    expect(layers[0]!.texture).toBe("item/name_tag");
    expect(layers[0]!.pos).toEqual([8 + 18, 18 + 18]); // slot 10 top-left
  });
  it("skips empty slots", () => {
    expect(containerItemLayers({ rows: 1 }, new Map())).toHaveLength(0);
  });
});

describe("regionPixelRect", () => {
  it("spans width x height slot cells from the top-left slot", () => {
    expect(regionPixelRect({ col: 0, row: 5, width: 5, height: 1 }, { rows: 6 }))
      .toEqual({ x: 8, y: 18 + 5 * 18, w: 5 * 18, h: 1 * 18 });
  });
});
