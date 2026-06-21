// src/renderers/skin/slim.ts
// Auto-detect the slim (Alex, 3px arms) vs classic (Steve, 4px arms) model from a skin texture.
// A slim skin leaves the right arm's extra (4th-pixel) columns transparent; sampling those
// "wide-only" pixels and finding them all empty means the skin is slim. Coordinates are in
// unflipped texture space (origin top-left), verified against vanilla steve.png / alex.png.

// Pixels opaque only on a wide arm, transparent on a slim arm (verified vs steve/alex).
// The right arm's extra column is at x=50/51 on the top/bottom faces (y16-19) and at
// x=54/55 on the side faces (y20-31).
const WIDE_ONLY: ReadonlyArray<readonly [number, number]> = [
  [50, 16],
  [51, 16],
  [50, 19],
  [51, 19],
  [54, 20],
  [55, 20],
  [54, 25],
  [55, 25],
  [54, 31],
  [55, 31],
];

/**
 * @param getAlpha 0..255 alpha of the skin texture at (x, y), origin top-left, unflipped.
 * @param height   Texture height; legacy 64x32 skins have no slim variant.
 */
export function detectSlim(getAlpha: (x: number, y: number) => number, height: number): boolean {
  if (height < 64) return false;
  return WIDE_ONLY.every(([x, y]) => getAlpha(x, y) === 0);
}
