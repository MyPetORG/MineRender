// test/formats/entity.test.ts
import { describe, it, expect } from "vitest";
import { resolveEntityModel, type EntityModelJson } from "../../src/formats/entity";

const models: Record<string, EntityModelJson> = {
  creeper: {
    parent: "base_quadruped",
    groups: [
      {
        name: "head",
        pivot: [0, 18, -4],
        cubes: [
          {
            origin: [-4, 18, -8],
            size: [8, 8, 8],
            uv: {
              left: [0, 8, 8, 16], right: [16, 8, 24, 16], top: [8, 0, 16, 8],
              bottom: [16, 0, 24, 8], front: [8, 8, 16, 16], back: [24, 8, 32, 16],
            },
          },
        ],
      },
    ],
  },
  base_quadruped: {
    groups: [
      {
        name: "body",
        cubes: [
          {
            origin: [-4, 6, -2],
            size: [8, 12, 4],
            uv: {
              left: [0, 0, 0, 0], right: [0, 0, 0, 0], top: [0, 0, 0, 0],
              bottom: [0, 0, 0, 0], front: [0, 0, 0, 0], back: [0, 0, 0, 0],
            },
          },
        ],
      },
    ],
  },
};

describe("resolveEntityModel", () => {
  it("walks the parent chain and child arrays overwrite parent arrays", async () => {
    const resolved = await resolveEntityModel("creeper", async (n) => models[n]!);
    // overwriteMerge: the child's `groups` array replaces the parent's array wholesale.
    expect(resolved.groups).toHaveLength(1);
    expect(resolved.groups[0]!.name).toBe("head");
  });

  it("strips the parent key and keeps cube data intact", async () => {
    const resolved = await resolveEntityModel("creeper", async (n) => models[n]!);
    expect((resolved as unknown as { parent?: string }).parent).toBeUndefined();
    expect(resolved.groups[0]!.cubes[0]!.size).toEqual([8, 8, 8]);
    expect(resolved.groups[0]!.cubes[0]!.uv.front).toEqual([8, 8, 16, 16]);
  });
});
