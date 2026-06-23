import { describe, it, expect } from "vitest";
import { getTileEntity } from "../../../src/renderers/model/tileEntities";

// The registry maps a block name to WHERE its geometry lives in Mojang's code (a runtime source) plus
// render config (texture, tint, flags) — it no longer bundles geometry. The bytecode → geometry
// extraction itself is covered by formats/jarModel.test.ts; here we check the manifest + config.

describe("getTileEntity", () => {
  it("resolves chest by bare and namespaced name", () => {
    expect(getTileEntity("chest")?.texture).toBe("entity/chest/normal");
    expect(getTileEntity("minecraft:chest")?.texture).toBe("entity/chest/normal");
  });

  it("does not treat signs as tile entities (they are real blocks with block models in 26.2)", () => {
    expect(getTileEntity("oak_sign")).toBeUndefined();
    expect(getTileEntity("warped_sign")).toBeUndefined();
  });

  it("returns undefined for non-tile-entities", () => {
    expect(getTileEntity("stone")).toBeUndefined();
  });

  it("sources chest geometry from the ChestRenderer (model class derived from the jar)", () => {
    // Derived spec: the renderer is named, the ChestModel class path is discovered at render time.
    expect(getTileEntity("chest")!.source.geom).toEqual({
      renderer: "ChestRenderer",
      layer: "createSingleBodyLayer",
    });
  });

  it("dyes each banner's cloth (cube 0) and sources flag+body layers", () => {
    const red = getTileEntity("red_banner")!;
    expect(red.texture).toBe("entity/banner/base");
    expect(red.tint).toBe(0xb02e26);
    expect(red.tintCube).toBe(0);
    expect(getTileEntity("black_banner")?.tint).toBe(0x1d1d21);
    expect(getTileEntity("white_banner")?.tint).toBe(0xf9fffe);
    // Flag layer (cube 0) is the geom; the body layer (pole+bar) is merged in. Standing => args [1].
    expect(red.source?.geom).toMatchObject({
      renderer: "BannerRenderer",
      layer: "createFlagLayer",
      args: [1],
    });
    expect(red.source?.layers?.[0]).toMatchObject({ layer: "createBodyLayer", args: [1] });
  });

  it("registers wall banners as the standing=false variant (no pole, so no skipCubes)", () => {
    const w = getTileEntity("red_wall_banner")!;
    expect(w.tint).toBe(0xb02e26);
    expect(w.tintCube).toBe(0);
    expect(w.skipCubes).toBeUndefined();
    expect(w.source?.geom).toMatchObject({ layer: "createFlagLayer", args: [0] });
    expect(getTileEntity("black_wall_banner")).toBeDefined();
  });

  it("registers mob skulls/heads (floor and wall) from the skull head model", () => {
    expect(getTileEntity("skeleton_skull")?.texture).toBe("entity/skeleton/skeleton");
    expect(getTileEntity("skeleton_wall_skull")?.texture).toBe("entity/skeleton/skeleton");
    expect(getTileEntity("wither_skeleton_skull")?.texture).toBe("entity/skeleton/wither_skeleton");
    expect(getTileEntity("zombie_wall_head")?.texture).toBe("entity/zombie/zombie");
    expect(getTileEntity("creeper_head")?.source?.geom).toMatchObject({ method: "createHeadModel" });
  });

  it("sources the piglin head from the AbstractPiglinModel.addHead helper", () => {
    const def = getTileEntity("piglin_head")!;
    expect(def.texture).toBe("entity/piglin/piglin");
    expect(def.source?.geom).toEqual({
      cls: "model/monster/piglin/AbstractPiglinModel",
      method: "addHead",
    });
    expect(getTileEntity("piglin_wall_head")?.texture).toBe("entity/piglin/piglin");
  });

  it("sources the decorated pot from its base + sides layers (multi-layer)", () => {
    const def = getTileEntity("decorated_pot")!;
    expect(def.doubleSide).toBe(true);
    expect(def.source?.geom).toMatchObject({ layer: "createBaseLayer" });
    expect(def.source?.layers?.[0]).toMatchObject({ layer: "createSidesLayer" });
  });

  it("sources copper golem statues from the mob model + statue setupAnim flip", () => {
    const def = getTileEntity("copper_golem_statue")!;
    expect(def.texture).toBe("entity/copper_golem/copper_golem");
    expect(def.source?.geom).toMatchObject({ layer: "createBodyLayer" });
    expect(def.source?.setupAnim).toBeDefined();
    expect(getTileEntity("waxed_oxidized_copper_golem_statue")?.texture).toBe(
      "entity/copper_golem/copper_golem_oxidized",
    );
  });

  it("sources the dragon head from DragonHeadModel", () => {
    const def = getTileEntity("dragon_head")!;
    expect(def.texture).toBe("entity/enderdragon/dragon");
    expect(def.source?.geom).toMatchObject({ renderer: "SkullBlockRenderer", layer: "createHeadLayer" });
    expect(getTileEntity("dragon_wall_head")?.texture).toBe("entity/enderdragon/dragon");
  });

  it("sources the conduit shell at runtime (no bundled geometry) and drops the shader-void end portal", () => {
    const conduit = getTileEntity("conduit")!;
    expect(conduit.source.geom).toMatchObject({ renderer: "ConduitRenderer", layer: "createShellLayer" });
    expect(conduit.transform).toEqual([["t", 8, 8, 8]]); // center-in-block (DEFAULT_TRANSFORMATION)
    // The end portal / gateway are a shader void — not registered (no honest geometry to show).
    expect(getTileEntity("end_portal")).toBeUndefined();
    expect(getTileEntity("end_gateway")).toBeUndefined();
  });

  it("registers copper chests (oxidation states + waxed) on the chest source", () => {
    expect(getTileEntity("copper_chest")?.texture).toBe("entity/chest/copper");
    expect(getTileEntity("oxidized_copper_chest")?.texture).toBe("entity/chest/copper_oxidized");
    expect(getTileEntity("waxed_exposed_copper_chest")?.texture).toBe("entity/chest/copper_exposed");
    expect(getTileEntity("copper_chest")?.source?.geom).toMatchObject({
      layer: "createSingleBodyLayer",
    });
  });

  it("registers coloured shulker boxes with a per-colour texture", () => {
    expect(getTileEntity("red_shulker_box")?.texture).toBe("entity/shulker/shulker_red");
    expect(getTileEntity("light_blue_shulker_box")?.texture).toBe(
      "entity/shulker/shulker_light_blue",
    );
    expect(getTileEntity("shulker_box")?.texture).toBe("entity/shulker/shulker");
    expect(getTileEntity("shulker_box")?.source?.geom).toMatchObject({
      renderer: "ShulkerBoxRenderer",
      layer: "createBoxLayer",
    });
  });
});
