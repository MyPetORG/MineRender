import { describe, it, expect, vi } from "vitest";
import { itemTexturePath, resolveIconKind, inventoryBlockCameraOptions } from "../../../src/renderers/gui/icons";
import type { AssetSource } from "../../../src/assets/source";

function fakeSource(models: Record<string, unknown>): AssetSource {
  return {
    root: "test://",
    resolve: (p: string) => `test://${p}`,
  };
}

// resolveIconKind loads models via loadModelJson(source, "item/<name>") and
// "block/<name>" as a fallback probe; mock both paths.
vi.mock("../../../src/assets/loaders", () => ({
  loadModelJson: vi.fn(async (_src, path: string) => {
    // item models
    if (path === "item/name_tag") return { parent: "item/generated", textures: { layer0: "item/name_tag" } };
    if (path === "item/ender_chest") return { parent: "item/template_chest" };
    // item/stone → no item model on MC 26.2
    if (path === "item/stone") throw new Error("404");
    // truly_unknown → no model at all
    if (path === "item/truly_unknown") throw new Error("404");
    // block models
    if (path === "block/stone") return { parent: "block/cube_all" };
    if (path === "block/ender_chest") return { parent: "builtin/entity" };
    if (path === "block/truly_unknown") throw new Error("404");
    // legacy: red_bed item model has block/ parent — still works via item-model branch
    if (path === "item/red_bed") return { parent: "block/red_bed" };
    // default fallback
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
  it("NAME_TAG: item model parent item/generated → 'item' (block probe not needed)", async () => {
    expect(await resolveIconKind("NAME_TAG", fakeSource({}))).toBe("item");
  });

  it("STONE: no item model (404) + block model present → 'block'", async () => {
    expect(await resolveIconKind("STONE", fakeSource({}))).toBe("block");
  });

  it("ENDER_CHEST: item model parent item/template_chest (ambiguous) + block model present → 'block'", async () => {
    expect(await resolveIconKind("ENDER_CHEST", fakeSource({}))).toBe("block");
  });

  it("truly_unknown: no item model + no block model → 'item' (safe default)", async () => {
    expect(await resolveIconKind("truly_unknown", fakeSource({}))).toBe("item");
  });

  it("RED_BED: item model parent block/ → 'block' (resolved in item-model branch, no probe)", async () => {
    expect(await resolveIconKind("RED_BED", fakeSource({}))).toBe("block");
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
