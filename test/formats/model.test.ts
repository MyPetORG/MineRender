// test/formats/model.test.ts
import { describe, it, expect } from "vitest";
import { resolveModel, type ModelJson } from "../../src/formats/model";

const models: Record<string, ModelJson> = {
  "block/stone": {
    parent: "block/cube_all",
    textures: { all: "block/stone" },
  },
  "block/cube_all": {
    parent: "block/cube",
    textures: { particle: "#all", down: "#all", up: "#all", north: "#all", east: "#all", south: "#all", west: "#all" },
  },
  "block/cube": {
    elements: [{
      from: [0, 0, 0], to: [16, 16, 16],
      faces: { north: { texture: "#north" }, south: { texture: "#south" } },
    }],
  },
};

describe("resolveModel", () => {
  it("merges textures down the parent chain and inherits elements", async () => {
    const resolved = await resolveModel("block/stone", async (n) => models[n]!);
    expect(resolved.elements).toHaveLength(1);
    expect(resolved.textures.all).toBe("block/stone");
    expect(resolved.textures.north).toBe("#all");
  });

  it("resolves #-references on element faces to concrete textures", async () => {
    const resolved = await resolveModel("block/stone", async (n) => models[n]!);
    // #north -> #all -> block/stone
    expect(resolved.elements[0]!.faces.north!.texture).toBe("block/stone");
  });

  it("merges item-display poses per context down the parent chain", async () => {
    const withDisplay: Record<string, ModelJson> = {
      "block/stone": {
        parent: "block/block",
        display: { gui: { rotation: [30, 225, 0], scale: [0.625, 0.625, 0.625] } },
      },
      "block/block": {
        display: { gui: { rotation: [0, 0, 0] }, ground: { translation: [0, 3, 0] } },
      },
    };
    const resolved = await resolveModel("block/stone", async (n) => withDisplay[n]!);
    // child's gui overrides the parent's gui; the parent's ground pose is inherited.
    expect(resolved.display?.gui?.rotation).toEqual([30, 225, 0]);
    expect(resolved.display?.gui?.scale).toEqual([0.625, 0.625, 0.625]);
    expect(resolved.display?.ground?.translation).toEqual([0, 3, 0]);
  });

  it("leaves display undefined when no model in the chain defines one", async () => {
    const resolved = await resolveModel("block/stone", async (n) => models[n]!);
    expect(resolved.display).toBeUndefined();
  });

  it("preserves an element's shade flag (used by respectShade)", async () => {
    const m: Record<string, ModelJson> = {
      "block/torch": {
        elements: [{ from: [7, 0, 7], to: [9, 10, 9], faces: {}, shade: false }],
      },
    };
    const resolved = await resolveModel("block/torch", async (n) => m[n]!);
    expect(resolved.elements[0]!.shade).toBe(false);
  });
});
