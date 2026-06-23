// src/assets/deriveBlockEntities.ts
// Derive the block-entity render registry from Mojang's client.jar bytecode at runtime, so the set of
// block entities and each one's geometry source are discovered from the jar rather than hardcoded.
// Parses four registries (no hardcoded entity/class names):
//   BlockEntityRenderers.<clinit>  → type → renderer   (resolving each `Renderer::new` invokedynamic
//                                                        through the BootstrapMethods table)
//   BlockEntityTypes.<clinit>      → type → its blocks
//   LayerDefinitions.createRoots() → ModelLayers.X → Model.createXxx   (the geometry-method table)
//   each renderer                  → its own create*Layer methods + the ModelLayers it bakes
// The companion prototype (tools/derive-registry) prints the full map; this module exposes it to the
// tile-entity registry.
const MC = "net/minecraft/";

/** Anything that can read a class's inflated bytes from the jar by path (JarSource satisfies this). */
export type ClassReader = { classBytes(path: string): Promise<Uint8Array> };

/** A geometry method to extract: the class (jar path, no .class) + the createXxxLayer method name. */
export interface GeomRef {
  cls: string;
  method: string;
}

export interface DerivedBlockEntities {
  /** block id (e.g. "chest") → the renderer class simple-name (e.g. "ChestRenderer"). */
  blockToRenderer: Map<string, string>;
  /** renderer simple-name → the geometry methods it builds (own create*Layer + baked ModelLayers). */
  rendererGeom: Map<string, GeomRef[]>;
  /**
   * renderer simple-name → the block-entity-atlas texture paths it references (entity/…), from
   * `SpriteMapper.defaultNamespaceApply("…")` calls. A single entry means an unambiguous texture;
   * several (or none) means a per-variant / shader / animated renderer the texture can't be auto-picked.
   */
  rendererTexture: Map<string, string[]>;
}

// ---- minimal class-file reader: constant pool (with owners), BootstrapMethods, method bytecode ----
interface ParsedClass {
  member(i: number): { owner: string; name: string; desc: string };
  /** name → longest body for that name (dodges synthetic bridge stubs; fine for unique methods). */
  code: Map<string, Uint8Array>;
  /** every method body, including each overload (e.g. a renderer's 3 constructors). */
  allBodies: Uint8Array[];
  /** the String value at a constant-pool index (for ldc), or undefined if it isn't a String. */
  ldcString(i: number): string | undefined;
  /** invokedynamic CP index → the impl method's owner class (LambdaMetafactory's 2nd bootstrap arg). */
  indyImplClass(i: number): string;
}

interface CpEntry {
  tag: number;
  str?: string;
  ref?: number;
  a?: number;
  b?: number;
}

function parseClass(bytes: Uint8Array): ParsedClass {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const u1 = () => bytes[p++]!;
  const u2 = () => ((p += 2), dv.getUint16(p - 2));
  const u4 = () => ((p += 4), dv.getUint32(p - 4));
  if (u4() !== 0xcafebabe) throw new Error("not a class file");
  u2();
  u2();
  const cpCount = u2();
  const cp: CpEntry[] = new Array(cpCount);
  for (let i = 1; i < cpCount; i++) {
    const tag = u1();
    if (tag === 1) {
      const len = u2();
      cp[i] = { tag, str: new TextDecoder().decode(bytes.subarray(p, p + len)) };
      p += len;
    } else if (tag === 3 || tag === 4) {
      cp[i] = { tag };
      p += 4;
    } else if (tag === 5 || tag === 6) {
      cp[i] = { tag };
      p += 8;
      i++; // long/double take two slots
    } else if (tag === 7 || tag === 8 || tag === 16 || tag === 19 || tag === 20) {
      cp[i] = { tag, ref: u2() };
    } else if (tag === 9 || tag === 10 || tag === 11 || tag === 12 || tag === 17 || tag === 18) {
      cp[i] = { tag, a: u2(), b: u2() };
    } else if (tag === 15) {
      cp[i] = { tag, ref: ((p += 1), u2()) }; // reference_kind (1) + reference_index (2)
    } else throw new Error(`unknown constant-pool tag ${tag}`);
  }
  const utf8 = (i: number) => cp[i]!.str!;
  const className = (i: number) => utf8(cp[i]!.ref!);
  const member = (i: number) => {
    const e = cp[i]!;
    const nt = cp[e.b!]!;
    return { owner: className(e.a!), name: utf8(nt.a!), desc: utf8(nt.b!) };
  };

  u2();
  u2();
  u2(); // access, this, super
  const ic = u2();
  p += ic * 2; // interfaces (NB: `p += u2()*2` would clobber u2()'s own advance)
  const skipAttrs = () => {
    const n = u2();
    for (let i = 0; i < n; i++) {
      u2();
      const len = u4();
      p += len;
    }
  };
  const skipMembers = () => {
    const n = u2();
    for (let i = 0; i < n; i++) {
      u2();
      u2();
      u2();
      skipAttrs();
    }
  };
  skipMembers(); // fields
  const code = new Map<string, Uint8Array>();
  const allBodies: Uint8Array[] = [];
  const mc = u2();
  for (let i = 0; i < mc; i++) {
    u2();
    const nameI = u2();
    u2();
    const ac = u2();
    let body: Uint8Array | null = null;
    for (let a = 0; a < ac; a++) {
      const an = u2();
      const len = u4();
      const end = p + len;
      if (utf8(an) === "Code") {
        u2();
        u2();
        const cl = u4();
        body = bytes.subarray(p, p + cl);
      }
      p = end;
    }
    if (body) {
      allBodies.push(body);
      const prev = code.get(utf8(nameI));
      if (!prev || body.length > prev.length) code.set(utf8(nameI), body);
    }
  }
  const bootstraps: { args: number[] }[] = [];
  const nAttr = u2();
  for (let a = 0; a < nAttr; a++) {
    const an = u2();
    const len = u4();
    const end = p + len;
    if (utf8(an) === "BootstrapMethods") {
      const n = u2();
      for (let b = 0; b < n; b++) {
        u2(); // bootstrap_method_ref (the LambdaMetafactory handle)
        const na = u2();
        const args: number[] = [];
        for (let k = 0; k < na; k++) args.push(u2());
        bootstraps.push({ args });
      }
    }
    p = end;
  }
  const ldcString = (i: number) => {
    const e = cp[i];
    return e?.tag === 8 ? utf8(e.ref!) : undefined;
  };
  const indyImplClass = (i: number) => member(cp[bootstraps[cp[i]!.a!]!.args[1]!]!.ref!).owner;
  return { member, code, allBodies, ldcString, indyImplClass };
}

// Fixed lengths of the opcodes we step over while scanning (others default to 1).
const OPLEN: Record<number, number> = {
  0x10: 2,
  0x11: 3,
  0x12: 2,
  0x13: 3,
  0x14: 3,
  0x15: 2,
  0x16: 2,
  0x17: 2,
  0x18: 2,
  0x19: 2,
  0x36: 2,
  0x37: 2,
  0x38: 2,
  0x39: 2,
  0x3a: 2,
  0xa7: 3,
  0xbb: 3,
  0xbc: 2,
  0xbd: 3,
  0xc0: 3,
  0xc1: 3,
  0xb2: 3,
  0xb3: 3,
  0xb4: 3,
  0xb5: 3,
  0xb6: 3,
  0xb7: 3,
  0xb8: 3,
  0xb9: 5,
  0xba: 5,
  0x84: 3,
  0x99: 3,
  0x9a: 3,
  0x9b: 3,
  0x9c: 3,
  0x9d: 3,
  0x9e: 3,
  0x9f: 3,
  0xa0: 3,
  0xa1: 3,
  0xa2: 3,
  0xa3: 3,
  0xa4: 3,
  0xa5: 3,
  0xa6: 3,
  0xc6: 3,
  0xc7: 3,
};
function scan(body: Uint8Array, on: (op: number, dv: DataView, c: number) => void): void {
  const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
  let c = 0;
  while (c < body.length) {
    on(body[c]!, dv, c);
    c += OPLEN[body[c]!] ?? 1;
  }
}

const cache = new Map<ClassReader, Promise<DerivedBlockEntities>>();

/** Derive the block-entity registry from the jar (cached per JarSource, i.e. per version). */
export function deriveBlockEntities(jar: ClassReader): Promise<DerivedBlockEntities> {
  let hit = cache.get(jar);
  if (!hit) {
    hit = build(jar);
    cache.set(jar, hit);
    // Don't memoise a failure — a transient jar drop must not permanently cache a broken derivation.
    hit.catch(() => {
      if (cache.get(jar) === hit) cache.delete(jar);
    });
  }
  return hit;
}

async function build(jar: ClassReader): Promise<DerivedBlockEntities> {
  const get = async (path: string) => parseClass(await jar.classBytes(MC + path + ".class"));

  // type field name → renderer simple-name (resolving each `Renderer::new` invokedynamic)
  const renderers = await get("client/renderer/blockentity/BlockEntityRenderers");
  const typeToRenderer = new Map<string, string>();
  let lastType: string | null = null;
  scan(renderers.code.get("<clinit>")!, (op, dv, c) => {
    if (op === 0xb2) {
      const m = renderers.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("BlockEntityTypes")) lastType = m.name;
    } else if (op === 0xba && lastType) {
      try {
        typeToRenderer.set(
          lastType,
          renderers
            .indyImplClass(dv.getUint16(c + 1))
            .split("/")
            .pop()!,
        );
      } catch {
        /* lambda-registered (not a direct Renderer::new) — left underived */
      }
      lastType = null;
    }
  });

  // type field name → its block ids
  const types = await get("world/level/block/entity/BlockEntityTypes");
  const typeToBlocks = new Map<string, string[]>();
  let blocks: string[] = [];
  scan(types.code.get("<clinit>")!, (op, dv, c) => {
    if (op === 0xb2) {
      const m = types.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("/Blocks")) blocks.push(m.name.toLowerCase());
    } else if (op === 0xb3) {
      const m = types.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("BlockEntityTypes")) {
        typeToBlocks.set(m.name, blocks);
        blocks = [];
      }
    }
  });

  // ModelLayers.X → { cls, method } that builds it
  const ld = await get("client/model/geom/LayerDefinitions");
  const layerMethod = new Map<string, GeomRef>();
  let lastLayer: string | null = null;
  scan(ld.code.get("createRoots")!, (op, dv, c) => {
    if (op === 0xb2) {
      const m = ld.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("/ModelLayers")) lastLayer = m.name;
    } else if (op === 0xb8) {
      const m = ld.member(dv.getUint16(c + 1));
      if (m.desc.endsWith("LayerDefinition;") && lastLayer) {
        // Normalise to the registry's net/minecraft/client/-relative cls (matches resolveTileEntity).
        layerMethod.set(lastLayer, {
          cls: m.owner.replace(/^net\/minecraft\/client\//, ""),
          method: m.name,
        });
        lastLayer = null;
      }
    }
  });

  // renderer simple-name → its geometry methods (own create*Layer + the ModelLayers it bakes) + the
  // block-entity-atlas textures it references.
  const rendererGeom = new Map<string, GeomRef[]>();
  const rendererTexture = new Map<string, string[]>();
  const blockToRenderer = new Map<string, string>();
  for (const [type, renderer] of typeToRenderer) {
    for (const b of typeToBlocks.get(type) ?? []) blockToRenderer.set(b, renderer);
    if (renderer === "BlockEntityRenderers" || rendererGeom.has(renderer)) continue;
    const cls = await get("client/renderer/blockentity/" + renderer);
    const found = new Map<string, GeomRef>();
    const textures = new Set<string>();
    const rendererCls = "renderer/blockentity/" + renderer; // net/minecraft/client/-relative
    for (const m of cls.code.keys())
      if (/^create\w*Layer$/.test(m))
        found.set(rendererCls + "." + m, { cls: rendererCls, method: m });
    for (const body of cls.allBodies) {
      // A texture is `ldc "<sprite>"` immediately before SpriteMapper.defaultNamespaceApply(); the
      // block-entities atlas lives under textures/entity/, so the path is "entity/" + the sprite name.
      let pendingTexture: string | undefined;
      scan(body, (op, dv, c) => {
        if (op === 0xb2) {
          const m = cls.member(dv.getUint16(c + 1));
          const g = m.owner.endsWith("/ModelLayers") ? layerMethod.get(m.name) : undefined;
          if (g) found.set(g.cls + "." + g.method, g);
        }
        const ldc =
          op === 0x12
            ? cls.ldcString(body[c + 1]!)
            : op === 0x13
              ? cls.ldcString(dv.getUint16(c + 1))
              : undefined;
        if (ldc !== undefined) {
          pendingTexture = ldc;
          return;
        }
        if ((op === 0xb6 || op === 0xb8 || op === 0xb9) && pendingTexture !== undefined) {
          if (cls.member(dv.getUint16(c + 1)).name === "defaultNamespaceApply")
            textures.add("entity/" + pendingTexture);
        }
        pendingTexture = undefined;
      });
    }
    rendererGeom.set(renderer, [...found.values()]);
    rendererTexture.set(renderer, [...textures]);
  }

  return { blockToRenderer, rendererGeom, rendererTexture };
}
