// Pure GUI container geometry: slot rects + pixel->slot hit-testing, in GUI texture
// pixel space. No DOM, no three.js. Built on GUI_POSITIONS.container.generic_54.
import { GUI_POSITIONS } from "../../formats/gui";
import type { GuiLayer } from "./layout";
import { itemTexturePath } from "./icons";

const COLS = 9;
const GEN = GUI_POSITIONS.container.generic_54;
const ORIGIN = GEN.top_origin!;        // [8, 18]
const OFFSET = GEN.item_offset!;        // [18, 18]
const WIDTH = GEN.uv[2];                // 176

/** A double-chest style container with `rows` rows (1-6) of 9 slots. */
export interface ContainerSpec {
  rows: number;
}

/** Slot bounds in GUI texture pixel space. */
export interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function slotCount(spec: ContainerSpec): number {
  return COLS * spec.rows;
}

export function slotRect(index: number, spec: ContainerSpec): SlotRect {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  return { x: ORIGIN[0] + col * OFFSET[0], y: ORIGIN[1] + row * OFFSET[1], w: OFFSET[0], h: OFFSET[1] };
}

export function slotAtPoint(x: number, y: number, spec: ContainerSpec): number | null {
  const localX = x - ORIGIN[0];
  const localY = y - ORIGIN[1];
  if (localX < 0 || localY < 0) return null;
  const col = Math.floor(localX / OFFSET[0]);
  const row = Math.floor(localY / OFFSET[1]);
  if (col < 0 || col >= COLS || row < 0 || row >= spec.rows) return null;
  return row * COLS + col;
}

export function containerMetrics(spec: ContainerSpec): { width: number; height: number; cols: number; rows: number } {
  return { width: WIDTH, height: ORIGIN[1] + spec.rows * OFFSET[1], cols: COLS, rows: spec.rows };
}

/** Pixel rect spanning a width×height block of slot cells from (col,row). */
export function regionPixelRect(
  region: { col: number; row: number; width: number; height: number },
  spec: ContainerSpec,
): SlotRect {
  const tl = slotRect(region.row * 9 + region.col, spec);
  return { x: tl.x, y: tl.y, w: region.width * tl.w, h: region.height * tl.h };
}

/** Material to render in a container slot. */
export interface ItemSpec {
  material: string;
}

/** Background layer = generic_54 cropped to the container body for `rows`. */
export function containerBackgroundLayer(spec: ContainerSpec): GuiLayer {
  const m = containerMetrics(spec);
  return { texture: "gui/container/generic_54", uv: [0, 0, m.width, m.height], name: "background" };
}

/** One flat item/* layer per occupied slot, positioned at the slot's top-left. */
export function containerItemLayers(spec: ContainerSpec, items: Map<number, ItemSpec>): GuiLayer[] {
  const layers: GuiLayer[] = [];
  for (const [index, item] of items) {
    const r = slotRect(index, spec);
    layers.push({ texture: itemTexturePath(item.material), pos: [r.x, r.y], name: `slot-${index}` });
  }
  return layers;
}
