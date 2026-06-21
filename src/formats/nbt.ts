import { read } from "nbtify";

/**
 * A single block placement produced from a parsed NBT structure or schematic.
 *
 * @property model    Blockstate/block name WITHOUT the "minecraft:" prefix, e.g. "stone".
 * @property position Position in MC model units (block index * 16, matching v1's `offset`).
 * @property variant  Sorted variant selector string, e.g. "facing=north,half=top".
 */
export interface BlockPlacement {
  model: string;
  position: [number, number, number];
  variant?: string;
}

/**
 * The parsed root compound, as returned by nbtify (`NBTData.data`).
 *
 * nbtify yields a plain nested tree: compounds are plain objects, lists are
 * arrays, string tags are plain strings, and numeric tags are Number-subclass
 * wrapper objects (Int8/Int16/Int32/Float32) so they need `Number(...)`
 * coercion. Longs surface as `bigint`. This is much flatter than
 * prismarine-nbt's `{ type, value: { value } }` shape.
 */
export type NbtRoot = Record<string, unknown>;

/**
 * Parse raw NBT bytes into the root compound.
 *
 * nbtify's `read()` auto-detects endianness and decompresses gzip/zlib
 * internally, so there is no separate decode/gunzip step.
 */
export async function parseNbt(raw: Uint8Array): Promise<NbtRoot> {
  return (await read(raw)).data as NbtRoot;
}

/** Anything {@link loadNbt} can read NBT from. */
export type NbtInput = string | Uint8Array | ArrayBuffer | Blob;

/**
 * Load and parse NBT from a URL (fetched), a File/Blob (read), an ArrayBuffer, or raw bytes —
 * the convenience wrapper around {@link parseNbt} (v1's ModelConverter.loadNBT {url}/{file}/{raw}).
 */
export async function loadNbt(input: NbtInput): Promise<NbtRoot> {
  let raw: Uint8Array;
  if (typeof input === "string") {
    raw = new Uint8Array(await (await fetch(input)).arrayBuffer());
  } else if (input instanceof Uint8Array) {
    raw = input;
  } else if (input instanceof ArrayBuffer) {
    raw = new Uint8Array(input);
  } else {
    // File/Blob (duck-typed so it works without a global Blob)
    raw = new Uint8Array(await input.arrayBuffer());
  }
  return parseNbt(raw);
}

/**
 * Special-case block names whose rendered blockstate isn't the literal block
 * name + variant string. Ported verbatim from v1 `modelConverter.js`
 * `specialVariants`.
 */
const specialVariants: Record<string, (properties: Record<string, string>) => string> = {
  stained_glass: (properties) => `${properties.color}_stained_glass`,
  planks: (properties) => `${properties.variant}_planks`,
};

/** Coerce an nbtify numeric tag (Number-subclass wrapper) to a plain number. */
function num(value: unknown): number {
  return Number(value);
}

/**
 * Convert a parsed Minecraft *structure* (`.nbt`) compound into block
 * placements.
 *
 * Same semantics as v1 `parseStructureData`: walks `palette` + `blocks`, skips
 * `minecraft:air`, builds a sorted `key=value,...` variant string, applies the
 * `specialVariants` overrides, and scales positions by 16. When only `palettes`
 * (multiple palettes) is present, the first palette is used.
 */
export function structureToModels(root: NbtRoot): BlockPlacement[] {
  // Reject prismarine-style { type: "..." } roots; real nbtify .data compounds have no top-level type field.
  if (typeof root.type === "string") {
    throw new Error(`Expected compound NBT root, got tag type "${root.type}"`);
  }
  if (!("blocks" in root) || !("palette" in root || "palettes" in root)) {
    throw new Error("Invalid NBT - missing blocks/palette(s)");
  }

  const palette = (
    "palette" in root
      ? (root.palette as Record<string, unknown>[])
      : (root.palettes as Record<string, unknown>[][])[0]
  ) as Record<string, unknown>[];

  if (!palette) {
    throw new Error("Invalid NBT - palette index 0 is unavailable");
  }

  const blocks = root.blocks as Record<string, unknown>[];
  const out: BlockPlacement[] = [];

  for (const block of blocks) {
    const entry = palette[num(block.state)] as Record<string, unknown>;
    if (!entry) continue;
    const name = entry.Name as string;
    if (name === "minecraft:air") {
      continue;
    }
    let shortName = name.slice("minecraft:".length);

    const pos = block.pos as unknown[];

    let variantString = "";
    if ("Properties" in entry && entry.Properties) {
      const props = entry.Properties as Record<string, string>;
      variantString = Object.entries(props)
        .map(([k, v]) => `${k}=${v}`)
        // Must match the game file ordering, or it won't resolve.
        .sort()
        .join(",");

      const special = specialVariants[shortName];
      if (special) {
        shortName = special(props);
        variantString = "";
      }
    }

    out.push({
      model: shortName,
      variant: variantString,
      position: [num(pos[0]) * 16, num(pos[1]) * 16, num(pos[2]) * 16],
    });
  }

  return out;
}

/**
 * Convert a parsed legacy *schematic* compound into block placements.
 *
 * Same semantics as v1 `parseSchematicData`: indexes `Blocks`/`Data` (plus the
 * optional `AddBlocks` high-nibble extension) by `(y * length + z) * width + x`,
 * maps each legacy `id:data` pair to a modern name via the injected
 * `idsToNames` map (keeping this module pure — no asset loading), skips air, and
 * scales positions by 16.
 *
 * @param idsToNames Legacy `"id:data"` -> `"minecraft:name[props]"` lookup,
 *                   injected by the caller so this module stays worker-safe.
 */
export function schematicToModels(
  root: NbtRoot,
  idsToNames: { blocks: Record<string, string> },
): BlockPlacement[] {
  const width = num(root.Width);
  const height = num(root.Height);
  const length = num(root.Length);

  const blocks = root.Blocks as ArrayLike<number>;
  const data = root.Data as ArrayLike<number>;
  const addBlocks = "AddBlocks" in root ? (root.AddBlocks as ArrayLike<number>) : undefined;

  const infoAt = (x: number, y: number, z: number): { id: number; data: number } => {
    const index = (y * length + z) * width + x;
    let id = (blocks[index] ?? 0) & 0xff;
    if (addBlocks && index >> 1 < addBlocks.length) {
      const add = addBlocks[index >> 1] ?? 0;
      if ((index & 1) === 0) {
        id = ((add & 0x0f) << 8) + id;
      } else {
        id = ((add & 0xf0) << 4) + id;
      }
    }
    return { id, data: data[index] ?? 0 };
  };

  const convertLegacy = (id: number, d: number): string =>
    idsToNames.blocks[`${id}:${d}`] ?? idsToNames.blocks[`${id}:0`] ?? "minecraft:air";

  const out: BlockPlacement[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let z = 0; z < length; z++) {
        const info = infoAt(x, y, z);
        if (info.id === 0 && info.data === 0) {
          continue;
        }
        const converted = convertLegacy(info.id, info.data);
        const split = converted.replace("minecraft:", "").replace("]", "").split("[");
        const shortName = split[0] ?? "";
        let variantString = split[1] ?? "";
        if (shortName === "air") {
          continue;
        }
        if (variantString !== "") {
          variantString = variantString.split(",").sort().join(",");
        }
        out.push({
          model: shortName,
          variant: variantString,
          position: [x * 16, y * 16, z * 16],
        });
      }
    }
  }

  return out;
}
