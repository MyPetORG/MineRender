import { describe, it, expect } from "vitest";
import { getTileEntity } from "../../../src/renderers/model/tileEntities";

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

  it("chest geometry has one group of three cubes", () => {
    const def = getTileEntity("chest")!;
    expect(def.model!.groups).toHaveLength(1);
    expect(def.model!.groups![0]!.cubes).toHaveLength(3);
  });

  it("dyes each banner's cloth (cube 0) from the shared base texture", () => {
    const red = getTileEntity("red_banner")!;
    expect(red.texture).toBe("entity/banner/base");
    expect(red.tint).toBe(0xb02e26);
    expect(red.tintCube).toBe(0);
    // All 16 dye colors are registered.
    expect(getTileEntity("black_banner")?.tint).toBe(0x1d1d21);
    expect(getTileEntity("white_banner")?.tint).toBe(0xf9fffe);
    // The flag (cube 0) is repositioned to hang from the crossbar — the renderer's runtime
    // `this.flag.y = -32`, which the builder-only geometry would otherwise miss.
    expect(getTileEntity("red_banner")?.model!.groups![0]!.cubes[0]!.origin[1]).toBe(-32);
  });

  it("registers wall banners that reuse the cloth tint but hide the pole", () => {
    const w = getTileEntity("red_wall_banner")!;
    expect(w.tint).toBe(0xb02e26);
    expect(w.tintCube).toBe(0);
    expect(w.skipCubes).toContain(1); // pole (cube 1) hidden
    expect(getTileEntity("black_wall_banner")).toBeDefined();
  });

  it("registers mob skulls/heads (floor and wall) on the shared head box", () => {
    expect(getTileEntity("skeleton_skull")?.texture).toBe("entity/skeleton/skeleton");
    expect(getTileEntity("skeleton_wall_skull")?.texture).toBe("entity/skeleton/skeleton");
    expect(getTileEntity("wither_skeleton_skull")?.texture).toBe("entity/skeleton/wither_skeleton");
    expect(getTileEntity("zombie_wall_head")?.texture).toBe("entity/zombie/zombie");
    expect(getTileEntity("creeper_head")?.model!.groups![0]!.cubes).toHaveLength(1);
  });

  it("uses real geometry for the piglin head, with the ears as rotated groups", () => {
    const def = getTileEntity("piglin_head")!;
    expect(def.texture).toBe("entity/piglin/piglin");
    const groups = def.model!.groups ?? [];
    const ears = groups.filter((g) => g.rotation?.some((r) => r !== 0));
    expect(ears).toHaveLength(2); // left_ear + right_ear, PartPose zRot ±π/6
    expect(getTileEntity("piglin_wall_head")?.texture).toBe("entity/piglin/piglin");
  });

  it("registers the decorated pot with rotated side groups (rotation support)", () => {
    const def = getTileEntity("decorated_pot")!;
    expect(def.doubleSide).toBe(true);
    const rotated = (def.model!.groups ?? []).filter((g) => g.rotation?.some((r) => r !== 0));
    expect(rotated.length).toBeGreaterThan(0);
  });

  it("uses real extracted geometry for copper golem statues (not the placeholder cube)", () => {
    const def = getTileEntity("copper_golem_statue")!;
    expect(def.texture).toBe("entity/copper_golem/copper_golem");
    // A humanoid statue: body/head/antenna/arms/legs — many more cubes than the 1-cube placeholder.
    expect(def.model!.groups![0]!.cubes.length).toBeGreaterThan(5);
    expect(def.transform).toBeDefined();
    expect(getTileEntity("waxed_oxidized_copper_golem_statue")?.texture).toBe(
      "entity/copper_golem/copper_golem_oxidized",
    );
  });

  it("uses real extracted geometry for the dragon head (named/inline-UV addBox + scaled)", () => {
    const def = getTileEntity("dragon_head")!;
    expect(def.texture).toBe("entity/enderdragon/dragon");
    expect(def.model!.groups![0]!.cubes.length).toBeGreaterThan(5); // head/lip/scales/nostrils/jaw
    expect(getTileEntity("dragon_wall_head")?.texture).toBe("entity/enderdragon/dragon");
  });

  it("still registers cube placeholders for the end portal/gateway (a shader void, not geometry)", () => {
    expect(getTileEntity("end_portal")?.texture).toBe("block/black_concrete");
    expect(getTileEntity("end_gateway")).toBeDefined();
  });

  it("registers copper chests (oxidation states + waxed) on the chest model", () => {
    expect(getTileEntity("copper_chest")?.texture).toBe("entity/chest/copper");
    expect(getTileEntity("oxidized_copper_chest")?.texture).toBe("entity/chest/copper_oxidized");
    // Waxed reuses the unwaxed texture.
    expect(getTileEntity("waxed_exposed_copper_chest")?.texture).toBe("entity/chest/copper_exposed");
  });

  it("registers coloured shulker boxes with a per-colour texture", () => {
    expect(getTileEntity("red_shulker_box")?.texture).toBe("entity/shulker/shulker_red");
    expect(getTileEntity("light_blue_shulker_box")?.texture).toBe(
      "entity/shulker/shulker_light_blue",
    );
    // The default (undyed) box keeps the plain texture.
    expect(getTileEntity("shulker_box")?.texture).toBe("entity/shulker/shulker");
  });
});
