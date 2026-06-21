import { describe, it, expect } from "vitest";
import * as MineRender from "../src/index";

describe("umbrella export surface", () => {
  it("exposes VERSION and all five renderer classes plus the Render base", () => {
    expect(typeof MineRender.VERSION).toBe("string");
    for (const name of [
      "Render",
      "SkinRender",
      "ModelRender",
      "EntityRender",
      "GuiRender",
      "CombinedRender",
    ]) {
      expect(typeof (MineRender as Record<string, unknown>)[name]).toBe("function");
    }
  });

  it("exposes AssetLoadError as a class", () => {
    expect(typeof (MineRender as Record<string, unknown>)["AssetLoadError"]).toBe("function");
  });
});
