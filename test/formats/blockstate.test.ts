import { describe, it, expect } from "vitest";
import {
  resolveBlockStateVariant,
  resolveMultipart,
  isMultipart,
  type BlockStateJson,
} from "../../src/formats/blockstate";

describe("resolveBlockStateVariant", () => {
  it("matches a single empty-key variant (full cube) and strips the namespace", () => {
    const bs: BlockStateJson = { variants: { "": { model: "minecraft:block/cobblestone" } } };
    expect(resolveBlockStateVariant(bs, "")).toEqual({
      model: "block/cobblestone",
      x: 0,
      y: 0,
      uvlock: false,
    });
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
    expect(resolveBlockStateVariant(bs, "axis=y")).toEqual({
      model: "block/oak_log",
      x: 0,
      y: 0,
      uvlock: false,
    });
    expect(resolveBlockStateVariant(bs, "axis=x")).toEqual({
      model: "block/oak_log_horizontal",
      x: 90,
      y: 90,
      uvlock: false,
    });
  });

  it("matches multi-property keys regardless of order, ignores extra props, captures uvlock", () => {
    const bs: BlockStateJson = {
      variants: {
        "facing=east,half=bottom,shape=straight": { model: "minecraft:block/oak_stairs" },
        "facing=north,half=bottom,shape=straight": {
          model: "minecraft:block/oak_stairs",
          y: 270,
          uvlock: true,
        },
      },
    };
    // block props are sorted and include waterlogged (irrelevant to the key)
    const r = resolveBlockStateVariant(
      bs,
      "facing=north,half=bottom,shape=straight,waterlogged=false",
    );
    expect(r).toEqual({ model: "block/oak_stairs", x: 0, y: 270, uvlock: true });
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

  it("falls back to the first variant for a stateless request (doors/trapdoors)", () => {
    // Every variant is keyed on properties — no "" key. Rendering by name with no state should
    // still produce a representative model rather than nothing.
    const bs: BlockStateJson = {
      variants: {
        "facing=east,half=lower,hinge=left,open=false": { model: "minecraft:block/acacia_door_bl" },
        "facing=west,half=upper,hinge=right,open=true": { model: "minecraft:block/acacia_door_tr" },
      },
    };
    expect(resolveBlockStateVariant(bs, "")?.model).toBe("block/acacia_door_bl");
    // a non-empty but unmatched variant still returns null
    expect(resolveBlockStateVariant(bs, "facing=south")).toBeNull();
  });

  it("prefers a straight, bottom shape for a stateless stairs request (not the first inner corner)", () => {
    // Stairs list an inner-corner variant FIRST; a preview should show a regular straight step.
    const bs: BlockStateJson = {
      variants: {
        "facing=east,half=bottom,shape=inner_left": { model: "minecraft:block/oak_stairs_inner" },
        "facing=east,half=top,shape=straight": { model: "minecraft:block/oak_stairs", x: 180 },
        "facing=east,half=bottom,shape=straight": { model: "minecraft:block/oak_stairs" },
      },
    };
    const r = resolveBlockStateVariant(bs, "");
    expect(r?.model).toBe("block/oak_stairs"); // straight + bottom, not inner_left and not top
    expect(r?.x).toBe(0); // bottom variant (no x), not the half=top one (x:180)
  });

  it("turns stairs to face=north when stateless (step toward a front camera), not other blocks", () => {
    const stairs: BlockStateJson = {
      variants: {
        "facing=east,half=bottom,shape=inner_left": { model: "minecraft:block/s_inner" },
        "facing=east,half=bottom,shape=straight": { model: "minecraft:block/s", y: 0 },
        "facing=north,half=bottom,shape=straight": { model: "minecraft:block/s", y: 270 },
      },
    };
    expect(resolveBlockStateVariant(stairs, "")?.y).toBe(270); // facing=north straight bottom
    // A plain directional block (no `shape`) keeps the first-variant fallback — not spun to north.
    const furnace: BlockStateJson = {
      variants: {
        "facing=south": { model: "minecraft:block/furnace_s" },
        "facing=north": { model: "minecraft:block/furnace_n" },
      },
    };
    expect(resolveBlockStateVariant(furnace, "")?.model).toBe("block/furnace_s");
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

describe("resolveMultipart", () => {
  // A glass-pane-style blockstate: an always-on post + one side part per connection.
  const paneBs: BlockStateJson = {
    multipart: [
      { apply: { model: "minecraft:block/glass_pane_post" } },
      { when: { north: "true" }, apply: { model: "minecraft:block/glass_pane_side" } },
      { when: { east: "true" }, apply: { model: "minecraft:block/glass_pane_side", y: 90 } },
      { when: { south: "true" }, apply: { model: "minecraft:block/glass_pane_side", y: 180 } },
      { when: { west: "true" }, apply: { model: "minecraft:block/glass_pane_side", y: 270 } },
    ],
  };

  it("always applies a when-less part and adds parts whose condition matches", () => {
    const parts = resolveMultipart(paneBs, "east=true,north=true,south=false,west=false");
    expect(parts.map((p) => `${p.model}@${p.y}`)).toEqual([
      "block/glass_pane_post@0", // always
      "block/glass_pane_side@0", // north=true
      "block/glass_pane_side@90", // east=true
    ]);
  });

  it("returns only the post when no connections match", () => {
    const parts = resolveMultipart(paneBs, "north=false,east=false,south=false,west=false");
    expect(parts).toHaveLength(1);
    expect(parts[0]!.model).toBe("block/glass_pane_post");
  });

  it("matches pipe-separated (OR) values within a clause", () => {
    const bs: BlockStateJson = {
      multipart: [{ when: { facing: "north|south" }, apply: { model: "minecraft:block/x" } }],
    };
    expect(resolveMultipart(bs, "facing=south")).toHaveLength(1);
    expect(resolveMultipart(bs, "facing=east")).toHaveLength(0);
  });

  it("evaluates OR conditions", () => {
    const bs: BlockStateJson = {
      multipart: [
        { when: { OR: [{ north: "true" }, { south: "true" }] }, apply: { model: "block/y" } },
      ],
    };
    expect(resolveMultipart(bs, "north=false,south=true")).toHaveLength(1);
    expect(resolveMultipart(bs, "north=false,south=false")).toHaveLength(0);
  });

  it("shows a stateless multipart in its connected form (assumes boolean props true)", () => {
    // A wall's post is gated on up=true; stateless preview assumes up=true so the post renders.
    // north=low is non-boolean, so it stays unmatched (no spurious side).
    const wallBs: BlockStateJson = {
      multipart: [
        { when: { up: "true" }, apply: { model: "minecraft:block/andesite_wall_post" } },
        { when: { north: "low" }, apply: { model: "minecraft:block/andesite_wall_side" } },
      ],
    };
    const parts = resolveMultipart(wallBs, "");
    expect(parts).toHaveLength(1);
    expect(parts[0]!.model).toBe("block/andesite_wall_post");
    // a non-empty state that matches nothing still yields nothing
    expect(resolveMultipart(wallBs, "up=false,north=none")).toHaveLength(0);
  });

  it("renders only true-gated parts for a mushroom-style true/false multipart when stateless", () => {
    // Each face has a skin (true) and pores (false) part — mutually exclusive. The connected
    // preview shows skin on every face, never both.
    const mushroomBs: BlockStateJson = {
      multipart: [
        { when: { north: "true" }, apply: { model: "minecraft:block/skin" } },
        { when: { up: "true" }, apply: { model: "minecraft:block/skin", x: 270 } },
        { when: { north: "false" }, apply: { model: "minecraft:block/inside" } },
        { when: { up: "false" }, apply: { model: "minecraft:block/inside", x: 270 } },
      ],
    };
    expect(resolveMultipart(mushroomBs, "").map((p) => p.model)).toEqual([
      "block/skin",
      "block/skin",
    ]);
  });
});
