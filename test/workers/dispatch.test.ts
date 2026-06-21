// test/workers/dispatch.test.ts
import { describe, it, expect } from "vitest";
import { write, Int32 } from "nbtify";
import { dispatch } from "../../src/workers/dispatch";
import { parseNbt } from "../../src/formats/nbt";
import type { ModelJson } from "../../src/formats/model";
import type { BlockPlacement } from "../../src/formats/nbt";

const models: Record<string, ModelJson> = {
  "block/stone": { parent: "block/cube_all", textures: { all: "block/stone" } },
  "block/cube_all": {
    parent: "block/cube",
    textures: { north: "#all", up: "#all", down: "#all", south: "#all", east: "#all", west: "#all" },
  },
  "block/cube": {
    elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { north: { texture: "#north" } } }],
  },
};

describe("dispatch", () => {
  it("resolves a model from a preloaded map", async () => {
    const res = await dispatch({ id: 1, kind: "resolveModel", name: "block/stone", models });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const resolved = res.result as { textures: Record<string, string> };
      expect(resolved.textures.all).toBe("block/stone");
      expect(res.id).toBe(1);
    }
  });

  it("resolves a model whose parent refs use the minecraft: namespace (real CDN models)", async () => {
    // Real vanilla models reference parents WITH the namespace (e.g. "minecraft:block/cube_all"),
    // while the preloaded map is keyed by NORMALIZED names. The worker loader must normalize lookups.
    const cdnModels: Record<string, ModelJson> = {
      "block/stone": { parent: "minecraft:block/cube_all", textures: { all: "block/stone" } },
      "block/cube_all": {
        parent: "minecraft:block/cube",
        textures: { up: "#all", down: "#all", north: "#all", south: "#all", east: "#all", west: "#all" },
      },
      "block/cube": {
        elements: [
          { from: [0, 0, 0], to: [16, 16, 16], faces: { up: { texture: "#up" }, down: { texture: "#down" } } },
        ],
      },
    };
    const res = await dispatch({ id: 9, kind: "resolveModel", name: "block/stone", models: cdnModels });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const resolved = res.result as { textures: Record<string, string>; elements: unknown[] };
      expect(resolved.elements).toHaveLength(1);
      expect(resolved.textures.all).toBe("block/stone");
    }
  });

  it("converts elements to geometries", async () => {
    const res = await dispatch({
      id: 2,
      kind: "elements",
      resolved: { textures: { all: "block/stone" }, elements: [
        { from: [0, 0, 0], to: [16, 16, 16], faces: { north: { texture: "block/stone" } } },
      ] },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const geos = res.result as Array<{ size: [number, number, number] }>;
      expect(geos[0]!.size).toEqual([16, 16, 16]);
    }
  });

  it("returns an error envelope when a kind throws", async () => {
    const res = await dispatch({
      id: 3,
      kind: "structure",
      root: { type: "list", value: {} }, // wrong root type -> structureToModels throws
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/compound/);
  });

  it("dispatches a structure request and returns placements (green path)", async () => {
    const structure = {
      palette: [
        { Name: "minecraft:air" },
        { Name: "minecraft:stone", Properties: { facing: "north", snowy: "false" } },
      ],
      blocks: [
        { state: new Int32(0), pos: [new Int32(0), new Int32(0), new Int32(0)] },
        { state: new Int32(1), pos: [new Int32(1), new Int32(2), new Int32(3)] },
      ],
    };
    const bytes = await write(structure as never);
    const root = await parseNbt(bytes);
    const res = await dispatch({ id: 4, kind: "structure", root });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const placements = res.result as BlockPlacement[];
      expect(placements).toHaveLength(1);
      expect(placements[0]).toEqual({
        model: "stone",
        variant: "facing=north,snowy=false",
        position: [16, 32, 48],
      });
      expect(res.id).toBe(4);
    }
  });

  it("dispatches a schematic request and returns placements (green path)", async () => {
    const schematic = {
      Width: new Int32(1),
      Height: new Int32(1),
      Length: new Int32(1),
      Blocks: new Int8Array([1]),
      Data: new Int8Array([0]),
    };
    const bytes = await write(schematic as never);
    const root = await parseNbt(bytes);
    const res = await dispatch({
      id: 5,
      kind: "schematic",
      root,
      idsToNames: { blocks: { "1:0": "minecraft:stone" } },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const placements = res.result as BlockPlacement[];
      expect(placements).toHaveLength(1);
      expect(placements[0]).toEqual({ model: "stone", variant: "", position: [0, 0, 0] });
      expect(res.id).toBe(5);
    }
  });
});
