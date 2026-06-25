import { describe, it, expect } from "vitest";
import {
  tileEntitiesFrom,
  ensureTileEntities,
  getTileEntity,
  tileEntityNames,
  dyeTint,
} from "../../../src/renderers/model/tileEntities";
import type { DerivedBlockEntities } from "../../../src/assets/deriveBlockEntities";

// The block list is DERIVED from the jar's block→renderer map (deriveBlockEntities); the registry then
// applies a per-renderer config for texture/flags. This fake stands in for what the jar yields, so the
// build is exercised offline. It includes a sign + bell whose renderers AREN'T configured → excluded.
const FAKE: DerivedBlockEntities = {
  blockToRenderer: new Map<string, string>([
    ["chest", "ChestRenderer"],
    ["trapped_chest", "ChestRenderer"],
    ["ender_chest", "ChestRenderer"],
    ["copper_chest", "ChestRenderer"],
    ["skeleton_skull", "SkullBlockRenderer"],
    ["skeleton_wall_skull", "SkullBlockRenderer"],
    ["wither_skeleton_skull", "SkullBlockRenderer"],
    ["creeper_head", "SkullBlockRenderer"],
    ["dragon_head", "SkullBlockRenderer"],
    ["piglin_head", "SkullBlockRenderer"],
    ["banner", "BannerRenderer"],
    ["wall_banner", "BannerRenderer"],
    ["shulker_box", "ShulkerBoxRenderer"],
    ["dyed_shulker_box", "ShulkerBoxRenderer"],
    ["conduit", "ConduitRenderer"],
    ["decorated_pot", "DecoratedPotRenderer"],
    ["copper_golem_statue", "CopperGolemStatueBlockRenderer"],
    ["enchanting_table", "EnchantTableRenderer"],
    ["oak_sign", "StandingSignRenderer"], // block-model renderer → must be excluded
    ["bell", "BellRenderer"], // needs an inline submit() transform → excluded
  ]),
  rendererGeom: new Map(),
  rendererTexture: new Map(),
};

describe("tile-entity registry (block list derived from the jar)", () => {
  const reg = tileEntitiesFrom(FAKE);

  it("builds the list from the jar's block→renderer map, excluding unconfigured renderers", () => {
    expect(reg.has("chest")).toBe(true);
    expect(reg.has("skeleton_wall_skull")).toBe(true); // wall variant comes from the jar, not hand-built
    expect(reg.has("oak_sign")).toBe(false); // signs are block-models
    expect(reg.has("bell")).toBe(false); // unconfigured renderer
    expect(reg.has("stone")).toBe(false); // not a block entity at all
  });

  it("expands copper oxidation/waxed variants the derivation misses (WeatheringCopperCollection)", () => {
    expect(reg.get("exposed_copper_chest")?.texture).toBe("entity/chest/copper_exposed");
    expect(reg.get("waxed_oxidized_copper_chest")?.texture).toBe("entity/chest/copper_oxidized");
    expect(reg.get("weathered_copper_golem_statue")?.texture).toBe(
      "entity/copper_golem/copper_golem_weathered",
    );
  });

  it("applies per-renderer texture + flag rules", () => {
    expect(reg.get("chest")?.texture).toBe("entity/chest/normal");
    expect(reg.get("ender_chest")?.texture).toBe("entity/chest/ender");
    expect(reg.get("skeleton_skull")?.texture).toBe("entity/skeleton/skeleton");
    expect(reg.get("skeleton_wall_skull")?.texture).toBe("entity/skeleton/skeleton");
    expect(reg.get("wither_skeleton_skull")?.texture).toBe("entity/skeleton/wither_skeleton");
    expect(reg.get("banner")?.dye).toBe("tint");
    expect(reg.get("shulker_box")?.dye).toBeUndefined();
    expect(reg.get("dyed_shulker_box")?.dye).toBe("texture");
    expect(reg.get("decorated_pot")?.doubleSide).toBe(true);
  });

  it("sources derived + special geometry correctly", () => {
    expect(reg.get("chest")?.source.geom).toEqual({
      renderer: "ChestRenderer",
      layer: "createSingleBodyLayer",
    });
    expect(reg.get("conduit")?.source.geom).toMatchObject({ layer: "createShellLayer" });
    expect(reg.get("dragon_head")?.source.geom).toMatchObject({ layer: "createHeadLayer" });
    expect(reg.get("piglin_head")?.source.geom).toEqual({
      cls: "model/monster/piglin/AbstractPiglinModel",
      method: "addHead",
    });
    // The enchanting-table texture is omitted → derived from the renderer at render time.
    expect(reg.get("enchanting_table")?.texture).toBeUndefined();
  });

  it("ensureTileEntities populates the live getTileEntity / tileEntityNames", () => {
    ensureTileEntities(FAKE);
    expect(getTileEntity("chest")?.texture).toBe("entity/chest/normal");
    expect(getTileEntity("minecraft:banner")?.dye).toBe("tint"); // namespaced lookup
    expect(getTileEntity("stone")).toBeUndefined();
    expect(tileEntityNames()).toContain("dyed_shulker_box");
    expect(tileEntityNames()).not.toContain("oak_sign");
  });

  it("maps a dye colour name to its tint", () => {
    expect(dyeTint("red")).toBe(0xb02e26);
    expect(dyeTint("black")).toBe(0x1d1d21);
    expect(dyeTint("not-a-colour")).toBe(0xf9fffe); // falls back to white
  });
});
