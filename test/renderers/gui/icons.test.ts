import { describe, it, expect, vi } from "vitest";
import { itemTexturePath, resolveIconKind, inventoryBlockCameraOptions } from "../../../src/renderers/gui/icons";
import type { AssetSource } from "../../../src/assets/source";

function fakeSource(models: Record<string, unknown>): AssetSource {
  return {
    root: "test://",
    resolve: (p: string) => `test://${p}`,
  };
}

// resolveIconKind loads models via loadModelJson(source, "item/<name>"); mock that module.
vi.mock("../../../src/assets/loaders", () => ({
  loadModelJson: vi.fn(async (_src, path: string) => {
    if (path.includes("item/name_tag")) return { parent: "item/generated", textures: { layer0: "item/name_tag" } };
    if (path.includes("item/red_bed")) return { parent: "block/red_bed" };
    if (path.includes("item/missing")) throw new Error("404");
    return { parent: "item/generated" };
  }),
}));

describe("itemTexturePath", () => {
  it("normalizes a bukkit material to an item texture path", () => {
    expect(itemTexturePath("NAME_TAG")).toBe("item/name_tag");
    expect(itemTexturePath("minecraft:name_tag")).toBe("item/name_tag");
  });
});

describe("resolveIconKind", () => {
  it("flags generated/handheld item models as flat items", async () => {
    expect(await resolveIconKind("NAME_TAG", fakeSource({}))).toBe("item");
  });
  it("flags block-parented item models as blocks", async () => {
    expect(await resolveIconKind("RED_BED", fakeSource({}))).toBe("block");
  });
  it("defaults to item when the model is missing", async () => {
    expect(await resolveIconKind("MISSING", fakeSource({}))).toBe("item");
  });
});

describe("inventoryBlockCameraOptions", () => {
  it("uses an orthographic inventory-angle camera sized to the request", () => {
    const o = inventoryBlockCameraOptions(48);
    expect(o.camera?.type).toBe("orthographic");
    expect(o.canvas).toEqual({ width: 48, height: 48 });
    expect(o.controls?.enabled).toBe(false);
  });
});
