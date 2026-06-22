import { describe, it, expect } from "vitest";
import { getTileEntity } from "../../../src/renderers/model/tileEntities";

describe("getTileEntity", () => {
  it("resolves chest by bare and namespaced name", () => {
    expect(getTileEntity("chest")?.texture).toBe("entity/chest/normal");
    expect(getTileEntity("minecraft:chest")?.texture).toBe("entity/chest/normal");
  });

  it("uses the block/ texture path for signs (moved out of entity/ in 26.2)", () => {
    expect(getTileEntity("oak_sign")?.texture).toBe("block/oak_sign");
  });

  it("returns undefined for non-tile-entities", () => {
    expect(getTileEntity("stone")).toBeUndefined();
  });

  it("chest geometry has one group of three cubes", () => {
    const def = getTileEntity("chest")!;
    expect(def.model.groups).toHaveLength(1);
    expect(def.model.groups![0]!.cubes).toHaveLength(3);
  });
});
