import { describe, it, expect } from "vitest";
import { layerNeedsFetch } from "../../../src/renderers/gui/GuiRender";
import type { GuiLayer } from "../../../src/renderers/gui/layout";

describe("layerNeedsFetch", () => {
  it("is true for a texture-name layer", () => {
    expect(layerNeedsFetch({ texture: "gui/container/generic_54" } as GuiLayer)).toBe(true);
  });
  it("is false for an image-source layer", () => {
    const img = { width: 16, height: 16 } as unknown as CanvasImageSource;
    expect(layerNeedsFetch({ texture: "", image: img } as GuiLayer)).toBe(false);
  });
});
