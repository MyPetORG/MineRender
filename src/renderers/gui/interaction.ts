// Pure DOM-point -> GUI-pixel conversion for a container letterboxed (uniform scale,
// centered) inside the canvas. Pairs with slotAtPoint for hit-testing.
import { containerMetrics, type ContainerSpec } from "./container";

/**
 * Convert a viewport pointer position to GUI texture pixel coordinates, assuming
 * the container body is letterboxed (uniform scale, centered) inside the canvas.
 *
 * @param args.clientX  Pointer clientX (viewport coordinate).
 * @param args.clientY  Pointer clientY (viewport coordinate).
 * @param args.rect     Bounding rect of the canvas element (from getBoundingClientRect).
 * @param args.spec     Container specification used to derive body dimensions.
 * @returns             `{ x, y }` in GUI texture pixel space.
 */
export function clientToGuiPixel(args: {
  clientX: number;
  clientY: number;
  rect: { left: number; top: number; width: number; height: number };
  spec: ContainerSpec;
}): { x: number; y: number } {
  const m = containerMetrics(args.spec);
  const scale = Math.min(args.rect.width / m.width, args.rect.height / m.height);
  const drawnW = m.width * scale;
  const drawnH = m.height * scale;
  const offsetX = (args.rect.width - drawnW) / 2;
  const offsetY = (args.rect.height - drawnH) / 2;
  const px = (args.clientX - args.rect.left - offsetX) / scale;
  const py = (args.clientY - args.rect.top - offsetY) / scale;
  return { x: px, y: py };
}
