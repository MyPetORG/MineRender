import { describe, it, expect } from "vitest";
import { detectSlim } from "../../../src/renderers/skin/slim";

describe("detectSlim", () => {
  it("is slim when all wide-only arm pixels are transparent", () => {
    expect(detectSlim(() => 0, 64)).toBe(true);
  });

  it("is classic (not slim) when the wide-only pixels are opaque", () => {
    expect(detectSlim(() => 255, 64)).toBe(false);
  });

  it("is classic when only some wide-only pixels are opaque", () => {
    // opaque at (54,20), transparent elsewhere → still classic (not ALL empty)
    const getAlpha = (x: number, y: number) => (x === 54 && y === 20 ? 255 : 0);
    expect(detectSlim(getAlpha, 64)).toBe(false);
  });

  it("treats legacy 64x32 skins as classic", () => {
    expect(detectSlim(() => 0, 32)).toBe(false);
  });
});
