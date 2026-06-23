// src/formats/blockstate.ts
// Minecraft blockstate resolution: maps a block's property/variant string onto the
// concrete model(s) + rotation declared in its `blockstates/<name>.json`. Supports both
// the `variants` form (one model per state) and the `multipart` form (fences, panes,
// walls, redstone — a union of parts whose `when` conditions match the block's properties).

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

/** A multipart `when` condition: an AND of `prop: "a|b"` clauses, or an OR/AND of sub-conditions. */
export type WhenCondition =
  | { OR: WhenCondition[] }
  | { AND: WhenCondition[] }
  | Record<string, string | number | boolean>;

export interface BlockStatePart {
  when?: WhenCondition;
  apply: BlockStateModelRef | BlockStateModelRef[];
}

export interface BlockStateJson {
  variants?: Record<string, BlockStateModelRef | BlockStateModelRef[]>;
  multipart?: BlockStatePart[];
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

/** Normalize a model ref (single, or first of a weighted list) into a ResolvedVariant. */
function toResolved(spec: BlockStateModelRef | BlockStateModelRef[]): ResolvedVariant | null {
  const chosen = Array.isArray(spec) ? spec[0] : spec;
  if (!chosen) return null;
  return {
    model: stripNamespace(chosen.model),
    x: chosen.x ?? 0,
    y: chosen.y ?? 0,
    uvlock: chosen.uvlock ?? false,
  };
}

/**
 * Resolve a block's variant string against its blockstate's `variants` map.
 *
 * @returns the chosen model path + rotation, or null when there is no `variants`
 *          map (multipart) or no key matches. When a variant maps to a weighted
 *          list of models, the first entry is chosen (deterministic).
 */
// Property values a stateless preview prefers when every variant is property-keyed: a straight,
// right-side-up shape. Without this, stairs default to their first-listed `shape=inner_left` variant.
const STATELESS_PREFERRED: Record<string, string> = { shape: "straight", half: "bottom" };
// Stair-like blocks (those with a `shape` property) additionally prefer facing=north, which turns the
// step to face a front camera (90° CCW from the first-listed facing=east) — the way Minecraft's
// inventory shows stairs. Scoped to `shape` blocks so it doesn't spin furnaces/dispensers around.
const STATELESS_PREFERRED_STAIRS: Record<string, string> = {
  ...STATELESS_PREFERRED,
  facing: "north",
};

export function resolveBlockStateVariant(
  bs: BlockStateJson,
  variant: string,
): ResolvedVariant | null {
  if (!bs.variants) return null;
  const props = parseProps(variant);
  for (const [key, spec] of Object.entries(bs.variants)) {
    if (!keyMatches(key, props)) continue;
    return toResolved(spec);
  }
  // No key matched. For a stateless request (empty variant) fall back to a representative default
  // state so a block whose every variant is keyed on properties (doors, trapdoors, stairs) renders
  // something instead of nothing. Prefer the most "default-looking" variant rather than blindly the
  // first declared one — stairs list an inner-corner shape first (`shape=inner_left`), which reads as
  // a wrong cornered block; a straight, right-side-up step is what a preview should show. A non-empty
  // but unmatched variant still returns null.
  if (variant === "") {
    const entries = Object.entries(bs.variants);
    const preferred = entries.some(([k]) => k.includes("shape="))
      ? STATELESS_PREFERRED_STAIRS
      : STATELESS_PREFERRED;
    let bestSpec = entries[0]?.[1];
    let bestScore = -1;
    for (const [key, spec] of entries) {
      const p = parseProps(key);
      let score = 0;
      for (const [pk, pv] of Object.entries(preferred)) if (p.get(pk) === pv) score += 1;
      if (score > bestScore) {
        bestScore = score;
        bestSpec = spec;
      }
    }
    return bestSpec ? toResolved(bestSpec) : null;
  }
  return null;
}

/** Does a multipart `when` condition match the block's properties? Absent → always. */
function matchesWhen(when: WhenCondition | undefined, props: Map<string, string>): boolean {
  if (!when) return true;
  if ("OR" in when && Array.isArray((when as { OR: WhenCondition[] }).OR)) {
    return (when as { OR: WhenCondition[] }).OR.some((c) => matchesWhen(c, props));
  }
  if ("AND" in when && Array.isArray((when as { AND: WhenCondition[] }).AND)) {
    return (when as { AND: WhenCondition[] }).AND.every((c) => matchesWhen(c, props));
  }
  // Plain object: AND of `prop: "a|b"` clauses (each value pipe-separated = OR).
  return Object.entries(when as Record<string, string | number | boolean>).every(([k, v]) => {
    const allowed = String(v).split("|");
    return allowed.includes(props.get(k) ?? "");
  });
}

/**
 * Resolve a `multipart` blockstate: the union of every part whose `when` condition
 * matches the block's properties (a part with no `when` always applies). Returns the
 * list of model refs to render together. The block's connection properties (north/east/…
 * for panes/fences/walls) come baked into the structure NBT, so no neighbour lookup is
 * needed here.
 */
/** Collect every property name referenced by a `when` condition (recursing through OR/AND). */
function collectWhenKeys(when: WhenCondition | undefined, keys: Set<string>): void {
  if (!when) return;
  if ("OR" in when && Array.isArray((when as { OR: WhenCondition[] }).OR)) {
    (when as { OR: WhenCondition[] }).OR.forEach((c) => collectWhenKeys(c, keys));
  } else if ("AND" in when && Array.isArray((when as { AND: WhenCondition[] }).AND)) {
    (when as { AND: WhenCondition[] }).AND.forEach((c) => collectWhenKeys(c, keys));
  } else {
    Object.keys(when as Record<string, unknown>).forEach((k) => keys.add(k));
  }
}

export function resolveMultipart(bs: BlockStateJson, variant: string): ResolvedVariant[] {
  if (!bs.multipart) return [];
  const props = parseProps(variant);
  // Stateless preview: assume every (boolean) connection property is "true" so a block renders in
  // its fully-present/connected form — mushroom skin on all six faces, a connected fence/wall/pane —
  // rather than a single face or a lone post. `false`-gated parts (e.g. mushroom pores) then drop
  // out, so mutually-exclusive true/false pairs don't both draw. Non-boolean props (redstone "side")
  // simply won't equal "true" and fall through to the first-part fallback below.
  if (variant === "") {
    const keys = new Set<string>();
    for (const part of bs.multipart) collectWhenKeys(part.when, keys);
    for (const k of keys) props.set(k, "true");
  }
  const out: ResolvedVariant[] = [];
  for (const part of bs.multipart) {
    if (!matchesWhen(part.when, props)) continue;
    const r = toResolved(part.apply);
    if (r) out.push(r);
  }
  // Still nothing matched (e.g. parts gated on non-boolean values): fall back to the first part so
  // the block shows its base shape instead of nothing.
  if (out.length === 0 && variant === "") {
    const first = bs.multipart[0] && toResolved(bs.multipart[0].apply);
    if (first) out.push(first);
  }
  return out;
}
