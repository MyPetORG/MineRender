// Pure GUI layout data + math. Ported verbatim from v1 src/gui/guiPositions.js
// and src/gui/guiHelper.js. No DOM, no Three.js.

export type Vec2 = [number, number];

export interface GuiLeaf {
  uv: [number, number, number, number];
  pos?: Vec2;
}

export interface GuiContainer {
  uv: [number, number, number, number];
  top_origin?: Vec2;
  left_origin?: Vec2;
  right_origin?: Vec2;
  item_offset?: Vec2;
}

/** Verbatim port of v1 src/gui/guiPositions.js. */
export const GUI_POSITIONS = {
  bars: {
    pink_empty: { uv: [0, 0, 182, 5] as [number, number, number, number] },
    pink_full: { uv: [0, 5, 182, 10] as [number, number, number, number] },
    cyan_empty: { uv: [0, 10, 182, 15] as [number, number, number, number] },
    cyan_full: { uv: [0, 15, 182, 20] as [number, number, number, number] },
    orange_empty: { uv: [0, 20, 182, 25] as [number, number, number, number] },
    orange_full: { uv: [0, 25, 182, 30] as [number, number, number, number] },
    green_empty: { uv: [0, 30, 182, 35] as [number, number, number, number] },
    green_full: { uv: [0, 35, 182, 40] as [number, number, number, number] },
    yellow_empty: { uv: [0, 40, 182, 45] as [number, number, number, number] },
    yellow_full: { uv: [0, 45, 182, 50] as [number, number, number, number] },
    purple_empty: { uv: [0, 50, 182, 55] as [number, number, number, number] },
    purple_full: { uv: [0, 55, 182, 60] as [number, number, number, number] },
    white_empty: { uv: [0, 60, 182, 65] as [number, number, number, number] },
    white_full: { uv: [0, 65, 182, 70] as [number, number, number, number] },
  },
  book: {
    base: { uv: [0, 0, 192, 192] as [number, number, number, number] },
    button_next: {
      uv: [0, 192, 23, 205] as [number, number, number, number],
      pos: [120, 156] as Vec2,
    },
    button_next_hover: {
      uv: [23, 192, 46, 205] as [number, number, number, number],
      pos: [120, 156] as Vec2,
    },
    button_prev: {
      uv: [0, 205, 23, 218] as [number, number, number, number],
      pos: [38, 156] as Vec2,
    },
    button_prev_hover: {
      uv: [23, 205, 46, 218] as [number, number, number, number],
      pos: [38, 156] as Vec2,
    },
  },
  container: {
    generic_54: {
      uv: [0, 0, 176, 222] as [number, number, number, number],
      top_origin: [8, 18] as Vec2,
      item_offset: [18, 18] as Vec2,
    },
    crafting_table: {
      uv: [0, 0, 176, 166] as [number, number, number, number],
      left_origin: [30, 17] as Vec2,
      right_origin: [124, 35] as Vec2,
      item_offset: [18, 18] as Vec2,
    },
  },
};

export function addPos(a: Vec2, b: Vec2, axis: "x" | "y" | "xy" = "xy"): Vec2 {
  if (axis === "x") return [a[0] + b[0], a[1]];
  if (axis === "y") return [a[0], a[1] + b[1]];
  return [a[0] + b[0], a[1] + b[1]];
}

export function subtractPos(a: Vec2, b: Vec2, axis: "x" | "y" | "xy" = "xy"): Vec2 {
  if (axis === "x") return [a[0] - b[0], a[1]];
  if (axis === "y") return [a[0], a[1] - b[1]];
  return [a[0] - b[0], a[1] - b[1]];
}

export function multiplyPos(a: Vec2, n: number, axis: "x" | "y" | "xy" = "xy"): Vec2 {
  if (axis === "x") return [a[0] * n, a[1]];
  if (axis === "y") return [a[0], a[1] * n];
  return [a[0] * n, a[1] * n];
}

/** Port of v1 guiHelper.inventorySlot. */
export function inventorySlot(n: number | Vec2, origin: Vec2, offset: Vec2, rowSize = 9): Vec2 {
  let row: number;
  let col: number;
  if (Array.isArray(n)) {
    col = n[0];
    row = n[1];
  } else {
    row = Math.floor(n / rowSize);
    col = n % rowSize;
  }
  return [origin[0] + col * offset[0], origin[1] + row * offset[1]];
}
