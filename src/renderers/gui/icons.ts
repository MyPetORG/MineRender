// Decide how a material renders in a slot (flat item texture vs 3D block model),
// by inspecting its item model JSON. Port of the mcIcons.tsx flat-vs-block decision.
import type { AssetSource } from "../../assets/source";
import { loadModelJson } from "../../assets/loaders";
import type { AssetCache } from "../../assets/cache";

export type IconKind = "item" | "block";

/** Normalize a Bukkit material id (NAME_TAG / minecraft:name_tag) to `item/<snake>`. */
export function itemTexturePath(material: string): string {
  const name = material.replace(/^minecraft:/, "").toLowerCase();
  return name.startsWith("item/") || name.startsWith("block/") ? name : `item/${name}`;
}

interface ModelJson {
  parent?: string;
  textures?: Record<string, string>;
}

/**
 * Decide whether `material` should be drawn as a flat item texture or a 3D block.
 * Loads the item model; a `block/*` parent (or a model that is itself a block model)
 * renders as a block. Generated/handheld items render flat. Missing or unreadable
 * models default to `item` (flat) — the cheapest safe fallback.
 */
export async function resolveIconKind(material: string, source: AssetSource, cache?: AssetCache): Promise<IconKind> {
  const name = material.replace(/^minecraft:/, "").toLowerCase();
  try {
    const model = await loadModelJson<ModelJson>(source, `item/${name}`, cache);
    const parent = (model.parent ?? "").replace(/^minecraft:/, "");
    if (parent.startsWith("block/") || parent === "builtin/entity") return "block";
    return "item";
  } catch {
    return "item";
  }
}
