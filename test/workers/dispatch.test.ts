// test/workers/dispatch.test.ts
import { describe, it, expect } from "vitest";
import { dispatch } from "../../src/workers/dispatch";
import type { ModelJson } from "../../src/formats/model";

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
});
