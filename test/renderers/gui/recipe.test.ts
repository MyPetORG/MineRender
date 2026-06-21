import { describe, it, expect } from "vitest";
import { recipe } from "../../../src/renderers/gui/recipe";

describe("recipe", () => {
  it("builds a shaped recipe: background + ingredients at slots + result", () => {
    const layers = recipe({
      pattern: ["XXX", " Y ", " Y "],
      key: { X: "iron_ingot", Y: "stick" },
      result: "iron_pickaxe",
    });
    // background first
    expect(layers[0]).toMatchObject({ texture: "gui/container/crafting_table", name: "background" });
    // 1 background + 3 iron + 2 stick + 1 result = 7
    expect(layers).toHaveLength(7);
    // left_origin [30,17], offset [18,18]
    const byName = Object.fromEntries(layers.map((l) => [l.name, l]));
    expect(byName["ingredient-0-0"]).toMatchObject({ texture: "item/iron_ingot", pos: [30, 17] });
    expect(byName["ingredient-2-0"]).toMatchObject({ pos: [66, 17] });
    expect(byName["ingredient-1-2"]).toMatchObject({ texture: "item/stick", pos: [48, 53] });
    expect(byName["result"]).toMatchObject({ texture: "item/iron_pickaxe", pos: [124, 35] });
  });

  it("ignores blank pattern cells and missing keys", () => {
    const layers = recipe({ pattern: ["X X"], key: { X: "item/coal" }, result: "torch" });
    // background + 2 coal + result
    expect(layers).toHaveLength(4);
    expect(layers.filter((l) => l.name?.startsWith("ingredient"))).toHaveLength(2);
  });

  it("fills a shapeless recipe left-to-right, top-to-bottom", () => {
    const layers = recipe({ type: "shapeless", ingredients: ["a", "b", "c", "d"], result: "e" });
    const byName = Object.fromEntries(layers.map((l) => [l.name, l]));
    expect(byName["ingredient-0-0"]).toMatchObject({ texture: "item/a", pos: [30, 17] });
    expect(byName["ingredient-0-1"]).toMatchObject({ texture: "item/d", pos: [30, 35] }); // 4th → row1,col0
  });

  it("leaves already-qualified texture paths alone", () => {
    const layers = recipe({ pattern: ["X"], key: { X: "block/dirt" }, result: "item/stick" });
    expect(layers.find((l) => l.name === "ingredient-0-0")?.texture).toBe("block/dirt");
  });
});
