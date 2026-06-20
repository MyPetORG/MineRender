import { describe, it, expect } from "vitest";
import { write, Int32 } from "nbtify";
import {
  parseNbt,
  structureToModels,
  schematicToModels,
} from "../../src/formats/nbt";

/**
 * Fixtures are built by round-tripping plain JS objects through nbtify's
 * `write()` (and back through `parseNbt`/`read`), exercising the real read path
 * rather than hand-coding nbtify's internal wrapper shape.
 */

describe("structureToModels", () => {
  it("skips air, applies x16 offset, and builds a sorted variant string", async () => {
    const structure = {
      palette: [
        { Name: "minecraft:air" },
        {
          Name: "minecraft:stone",
          // intentionally out of alphabetical order to prove sorting
          Properties: { snowy: "true", facing: "north" },
        },
      ],
      blocks: [
        // air -> skipped
        { state: new Int32(0), pos: [new Int32(0), new Int32(0), new Int32(0)] },
        // stone -> kept
        { state: new Int32(1), pos: [new Int32(1), new Int32(2), new Int32(3)] },
      ],
    };

    const bytes = await write(structure as never);
    const root = await parseNbt(bytes);
    const placements = structureToModels(root);

    expect(placements).toHaveLength(1);
    expect(placements[0]).toEqual({
      model: "stone",
      variant: "facing=north,snowy=true",
      position: [16, 32, 48],
    });
  });

  it("applies stained_glass special variant", async () => {
    const structure = {
      palette: [
        {
          Name: "minecraft:stained_glass",
          Properties: { color: "red" },
        },
      ],
      blocks: [
        { state: new Int32(0), pos: [new Int32(1), new Int32(0), new Int32(0)] },
      ],
    };

    const bytes = await write(structure as never);
    const placements = structureToModels(await parseNbt(bytes));

    expect(placements).toEqual([
      { model: "red_stained_glass", variant: "", position: [16, 0, 0] },
    ]);
  });

  it("reads the first palette when only `palettes` is present", async () => {
    const structure = {
      palettes: [
        // palette index 0
        [{ Name: "minecraft:stone" }],
        // palette index 1 (ignored)
        [{ Name: "minecraft:dirt" }],
      ],
      blocks: [
        { state: new Int32(0), pos: [new Int32(0), new Int32(0), new Int32(0)] },
      ],
    };

    const bytes = await write(structure as never);
    const placements = structureToModels(await parseNbt(bytes));

    expect(placements).toEqual([
      { model: "stone", variant: "", position: [0, 0, 0] },
    ]);
  });
});

describe("schematicToModels", () => {
  it("maps a legacy id:data to a name and offsets by x16", async () => {
    const schematic = {
      Width: new Int32(1),
      Height: new Int32(1),
      Length: new Int32(1),
      Blocks: new Int8Array([1]),
      Data: new Int8Array([0]),
    };

    const bytes = await write(schematic as never);
    const root = await parseNbt(bytes);
    const placements = schematicToModels(root, {
      blocks: { "1:0": "minecraft:stone" },
    });

    expect(placements).toEqual([
      { model: "stone", variant: "", position: [0, 0, 0] },
    ]);
  });

  it("skips air and parses an embedded variant selector", async () => {
    // 1x1x2 along the Z (Length) axis: index 0 -> stone, index 1 -> air.
    const schematic = {
      Width: new Int32(1),
      Height: new Int32(1),
      Length: new Int32(2),
      Blocks: new Int8Array([5, 0]),
      Data: new Int8Array([0, 0]),
    };

    const bytes = await write(schematic as never);
    const root = await parseNbt(bytes);
    const placements = schematicToModels(root, {
      blocks: {
        // out-of-order props prove the variant gets re-sorted
        "5:0": "minecraft:oak_log[axis=y,foo=bar]",
        "0:0": "minecraft:air",
      },
    });

    expect(placements).toEqual([
      { model: "oak_log", variant: "axis=y,foo=bar", position: [0, 0, 0] },
    ]);
  });
});
