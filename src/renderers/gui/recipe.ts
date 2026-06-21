// src/renderers/gui/recipe.ts
// Build GuiRender layers for a crafting recipe (port of v1 guiHelper.recipe): the crafting-
// table background plus each ingredient item placed in its 3x3 slot and the result item.
import { GUI_POSITIONS, addPos } from "../../formats/gui";
import type { GuiLayer } from "./layout";

/** A shaped recipe: `pattern` rows reference single-char keys; spaces are empty slots. */
export interface ShapedRecipe {
  type?: "shaped";
  pattern: string[];
  /** Map of pattern char → item texture name (e.g. "X" → "item/stick"). */
  key: Record<string, string>;
  /** Result item texture name (e.g. "item/diamond_pickaxe"). */
  result: string;
}

/** A shapeless recipe: up to 9 ingredients filled left-to-right, top-to-bottom. */
export interface ShapelessRecipe {
  type: "shapeless";
  ingredients: string[];
  result: string;
}

export type Recipe = ShapedRecipe | ShapelessRecipe;

/** Prefix a bare item name with `item/` (leave already-qualified paths alone). */
function itemTexture(name: string): string {
  return name.includes("/") ? name : `item/${name}`;
}

/**
 * Convert a crafting recipe into the GuiRender layer list: the crafting-table GUI texture
 * plus each ingredient and the result positioned in their slots. The GUI texture defaults to
 * the vanilla `gui/container/crafting_table` (override via `background`).
 */
export function recipe(r: Recipe, background = "gui/container/crafting_table"): GuiLayer[] {
  const ct = GUI_POSITIONS.container.crafting_table;
  const [ox, oy] = ct.item_offset;
  // Background is the full GUI texture (no uv crop) so item slot positions align to it.
  const layers: GuiLayer[] = [{ texture: background, name: "background" }];

  const place = (item: string, col: number, row: number) => {
    layers.push({
      texture: itemTexture(item),
      pos: addPos(ct.left_origin, [col * ox, row * oy]),
      name: `ingredient-${col}-${row}`,
    });
  };

  if ("pattern" in r) {
    r.pattern.forEach((rowStr, row) => {
      [...rowStr].forEach((ch, col) => {
        if (ch === " ") return;
        const item = r.key[ch];
        if (item) place(item, col, row);
      });
    });
  } else {
    r.ingredients.slice(0, 9).forEach((item, i) => place(item, i % 3, Math.floor(i / 3)));
  }

  layers.push({ texture: itemTexture(r.result), pos: ct.right_origin, name: "result" });
  return layers;
}
