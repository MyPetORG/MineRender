// src/formats/blockstate.ts
// Minimal Minecraft blockstate resolution: maps a block's property/variant string
// onto the concrete model + rotation declared in its `blockstates/<name>.json`.
// Supports the `variants` form only; `multipart` (fences, panes, walls, redstone)
// is reported via isMultipart() so callers can skip it.

export interface BlockStateModelRef {
  /** Model path, may carry a "minecraft:" namespace, e.g. "minecraft:block/oak_stairs". */
  model: string;
  /** Clockwise rotation about the X axis, in degrees (0/90/180/270). */
  x?: number;
  /** Clockwise rotation about the Y axis, in degrees (0/90/180/270). */
  y?: number;
  uvlock?: boolean;
  weight?: number;
}

export interface BlockStateJson {
  variants?: Record<string, BlockStateModelRef | BlockStateModelRef[]>;
  multipart?: unknown[];
}

export interface ResolvedVariant {
  /** Full model path, namespace-stripped, e.g. "block/oak_stairs". */
  model: string;
  /** Clockwise X rotation in degrees. */
  x: number;
  /** Clockwise Y rotation in degrees. */
  y: number;
  /** When true, the texture stays world-aligned (not rotated with the block). */
  uvlock: boolean;
}

/** True when the blockstate uses the (unsupported) multipart form. */
export function isMultipart(bs: BlockStateJson): boolean {
  return Array.isArray(bs.multipart) && !bs.variants;
}

/** Parse "facing=east,half=bottom" → Map. Empty string → empty map. */
function parseProps(s: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!s) return out;
  for (const pair of s.split(",")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    out.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  return out;
}

/**
 * A blockstate variant key matches when every `k=v` it lists is present in the
 * block's properties. The empty key (single-variant blocks) always matches.
 */
function keyMatches(key: string, props: Map<string, string>): boolean {
  if (key === "") return true;
  for (const pair of key.split(",")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    if (props.get(pair.slice(0, eq)) !== pair.slice(eq + 1)) return false;
  }
  return true;
}

function stripNamespace(model: string): string {
  const c = model.indexOf(":");
  return c === -1 ? model : model.slice(c + 1);
}

/**
 * Resolve a block's variant string against its blockstate's `variants` map.
 *
 * @returns the chosen model path + rotation, or null when there is no `variants`
 *          map (multipart) or no key matches. When a variant maps to a weighted
 *          list of models, the first entry is chosen (deterministic).
 */
export function resolveBlockStateVariant(
  bs: BlockStateJson,
  variant: string,
): ResolvedVariant | null {
  if (!bs.variants) return null;
  const props = parseProps(variant);
  for (const [key, spec] of Object.entries(bs.variants)) {
    if (!keyMatches(key, props)) continue;
    const chosen = Array.isArray(spec) ? spec[0] : spec;
    if (!chosen) return null;
    return {
      model: stripNamespace(chosen.model),
      x: chosen.x ?? 0,
      y: chosen.y ?? 0,
      uvlock: chosen.uvlock ?? false,
    };
  }
  return null;
}
