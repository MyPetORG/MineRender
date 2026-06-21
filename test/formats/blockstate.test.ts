import { describe, it, expect } from "vitest";
import {
  resolveBlockStateVariant,
  isMultipart,
  type BlockStateJson,
} from "../../src/formats/blockstate";

describe("resolveBlockStateVariant", () => {
  it("matches a single empty-key variant (full cube) and strips the namespace", () => {
    const bs: BlockStateJson = { variants: { "": { model: "minecraft:block/cobblestone" } } };
    expect(resolveBlockStateVariant(bs, "")).toEqual({ model: "block/cobblestone", x: 0, y: 0 });
  });

  it("matches a key that is a SUBSET of the block's properties (log axis)", () => {
    const bs: BlockStateJson = {
      variants: {
        "axis=x": { model: "minecraft:block/oak_log_horizontal", x: 90, y: 90 },
        "axis=y": { model: "minecraft:block/oak_log" },
        "axis=z": { model: "minecraft:block/oak_log_horizontal", x: 90 },
      },
    };
    // structure-derived variant carries extra props beyond the key
    expect(resolveBlockStateVariant(bs, "axis=y")).toEqual({ model: "block/oak_log", x: 0, y: 0 });
    expect(resolveBlockStateVariant(bs, "axis=x")).toEqual({
      model: "block/oak_log_horizontal",
      x: 90,
      y: 90,
    });
  });

  it("matches multi-property keys regardless of order and ignores extra block props", () => {
    const bs: BlockStateJson = {
      variants: {
        "facing=east,half=bottom,shape=straight": { model: "minecraft:block/oak_stairs" },
        "facing=north,half=bottom,shape=straight": { model: "minecraft:block/oak_stairs", y: 270 },
      },
    };
    // block props are sorted and include waterlogged (irrelevant to the key)
    const r = resolveBlockStateVariant(
      bs,
      "facing=north,half=bottom,shape=straight,waterlogged=false",
    );
    expect(r).toEqual({ model: "block/oak_stairs", x: 0, y: 270 });
  });

  it("picks the first entry when a variant maps to a weighted list", () => {
    const bs: BlockStateJson = {
      variants: {
        "": [
          { model: "minecraft:block/stone", weight: 3 },
          { model: "minecraft:block/stone_mirrored" },
        ],
      },
    };
    expect(resolveBlockStateVariant(bs, "")?.model).toBe("block/stone");
  });

  it("returns null when no key matches", () => {
    const bs: BlockStateJson = { variants: { "axis=y": { model: "minecraft:block/oak_log" } } };
    expect(resolveBlockStateVariant(bs, "axis=x")).toBeNull();
  });

  it("returns null for a multipart blockstate (unsupported)", () => {
    const bs: BlockStateJson = {
      multipart: [{ apply: { model: "minecraft:block/glass_pane_post" } }],
    };
    expect(resolveBlockStateVariant(bs, "")).toBeNull();
    expect(isMultipart(bs)).toBe(true);
  });

  it("isMultipart is false for a variants blockstate", () => {
    expect(isMultipart({ variants: { "": { model: "minecraft:block/stone" } } })).toBe(false);
  });
});
