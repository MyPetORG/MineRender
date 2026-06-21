import { describe, it, expect } from "vitest";
import * as global from "../src/global";

describe("global namespace object", () => {
  it("collects VERSION and all five renderer classes", () => {
    expect(typeof global.VERSION).toBe("string");
    expect(typeof global.SkinRender).toBe("function");
    expect(typeof global.ModelRender).toBe("function");
    expect(typeof global.EntityRender).toBe("function");
    expect(typeof global.GuiRender).toBe("function");
    expect(typeof global.CombinedRender).toBe("function");
  });

  it("exports Render base class and asset/format helpers", () => {
    expect(typeof global.Render).toBe("function");
    expect(typeof global.McAssetCloudSource).toBe("function");
    expect(typeof global.parseNbt).toBe("function");
    expect(typeof global.structureToModels).toBe("function");
    expect(typeof global.schematicToModels).toBe("function");
  });
});
