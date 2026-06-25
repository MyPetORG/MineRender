// Decide how a material renders in a slot (flat item texture vs 3D block model),
// by inspecting its item model JSON. Port of the mcIcons.tsx flat-vs-block decision.
import type { AssetSource } from "../../assets/source";
import { loadModelJson } from "../../assets/loaders";
import type { AssetCache } from "../../assets/cache";
import { ModelRender, type ModelRenderOptions } from "../model";

export type IconKind = "item" | "block";

/** Normalize a Bukkit material id (NAME_TAG / minecraft:name_tag) to `item/<snake>`. */
export function itemTexturePath(material: string): string {
  const name = material.replace(/^minecraft:/, "").toLowerCase();
  return name.startsWith("item/") || name.startsWith("block/") ? name : `item/${name}`;
}

/**
 * Decide whether `material` should be drawn as a flat item texture or a 3D block.
 *
 * MC 26.2 removed `models/item/<name>.json` for most blocks, so a missing item
 * model is no longer a reliable signal of "flat item". The heuristic is:
 *
 * 1. Try to load `item/<name>` model.
 *    - parent starts with `block/` or is `builtin/entity` → "block" (definitive).
 *    - parent starts with `item/generated` or `item/handheld` → "item" (definitive).
 *    - parent is anything else (e.g. `item/template_chest`) → ambiguous, fall through.
 *    - model missing (404) → fall through.
 * 2. Block-model probe: try to load `block/<name>`.
 *    - success → "block".
 *    - failure → "item" (safe default: flat; renderer will placeholder on missing texture).
 */
export async function resolveIconKind(material: string, source: AssetSource, cache?: AssetCache): Promise<IconKind> {
  const name = material.replace(/^minecraft:/, "").toLowerCase();

  try {
    const model = await loadModelJson(source, `item/${name}`, cache);
    const parent = (model.parent ?? "").replace(/^minecraft:/, "");
    if (parent.startsWith("block/") || parent === "builtin/entity") return "block";
    if (parent.startsWith("item/generated") || parent.startsWith("item/handheld")) return "item";
    // Ambiguous item model (e.g. item/template_chest, template_bed): fall through to probe.
  } catch {
    // No item model (common for blocks on MC 26.2): fall through to probe.
  }

  // Block-model probe.
  try {
    await loadModelJson(source, `block/${name}`, cache);
    return "block";
  } catch {
    return "item";
  }
}

/**
 * Return `ModelRenderOptions` for the classic inventory block framing: orthographic camera
 * at an isometric-ish angle (x=12, y=12, z=12), controls disabled, canvas sized to `size×size`.
 * Transparent background is achieved by calling `toImage(true)` (trim) after rendering — there
 * is no `background` field in `RenderOptions`; the alpha channel is set by the WebGL renderer's
 * `alpha:true` configuration inside `Render`.
 *
 * @param size  Canvas edge length in pixels (the rendered icon will fill this square).
 */
export function inventoryBlockCameraOptions(size: number): ModelRenderOptions {
  return {
    camera: { type: "orthographic", x: 12, y: 12, z: 12, target: [0, 0, 0] },
    controls: { enabled: false, zoom: false, rotate: false, pan: false, autoRotate: false, autoRotateSpeed: 0 },
    canvas: { width: size, height: size },
  } satisfies ModelRenderOptions;
}

/**
 * Render `block/<material>` to an offscreen `ModelRender` and resolve an `<img>` whose
 * `src` is a data-URL PNG of the cropped icon (transparent border trimmed). Intended for
 * compositing as a `GuiLayer.image`.
 *
 * Requires a real browser + WebGL context — do **not** call this in jsdom unit tests.
 *
 * @param material  Bukkit/Minecraft material id (`NAME_TAG`, `minecraft:stone`, …).
 * @param source    Asset source to load block models and textures from.
 * @param size      Canvas edge in pixels (default 48).
 */
export async function renderBlockIconImage(
  material: string,
  source: AssetSource,
  size = 48,
): Promise<HTMLImageElement> {
  const name = material.replace(/^minecraft:/, "").toLowerCase();
  const host = document.createElement("div");
  host.style.cssText = `position:absolute;left:-9999px;top:-9999px;width:${size}px;height:${size}px;`;
  document.body.appendChild(host);
  const mr = new ModelRender({ ...inventoryBlockCameraOptions(size), source }, host);
  await mr.render([`block/${name}`]);
  const dataUrl = mr.toImage(true); // trim transparent border
  mr.dispose();
  host.remove();
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}
