import { describe, it, expect } from "vitest";
import {
  GUI_POSITIONS,
  addPos,
  subtractPos,
  multiplyPos,
  inventorySlot,
} from "../../src/formats/gui";

describe("GUI_POSITIONS", () => {
  it("ports the crafting_table container coordinates verbatim", () => {
    const ct = GUI_POSITIONS.container.crafting_table;
    expect(ct.uv).toEqual([0, 0, 176, 166]);
    expect(ct.left_origin).toEqual([30, 17]);
    expect(ct.right_origin).toEqual([124, 35]);
    expect(ct.item_offset).toEqual([18, 18]);
  });
  it("ports a bar UV verbatim", () => {
    expect(GUI_POSITIONS.bars.pink_full.uv).toEqual([0, 5, 182, 10]);
  });
});

describe("pos helpers", () => {
  it("adds/subtracts/multiplies on the requested axis", () => {
    expect(addPos([1, 2], [10, 20])).toEqual([11, 22]);
    expect(addPos([1, 2], [10, 20], "x")).toEqual([11, 2]);
    expect(subtractPos([10, 20], [1, 2], "y")).toEqual([10, 18]);
    expect(multiplyPos([3, 4], 2)).toEqual([6, 8]);
    expect(multiplyPos([3, 4], 2, "y")).toEqual([3, 8]);
  });
});

describe("inventorySlot", () => {
  it("computes a slot from a linear index with default row size", () => {
    // index 10 with rowSize 9 -> row 1, col 1
    expect(inventorySlot(10, [8, 18], [18, 18])).toEqual([8 + 18, 18 + 18]);
  });
  it("computes a slot from a [col,row] pair with a custom row size", () => {
    expect(inventorySlot([2, 1], [30, 17], [18, 18], 3)).toEqual([30 + 36, 17 + 18]);
  });
});
