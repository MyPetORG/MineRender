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
});
