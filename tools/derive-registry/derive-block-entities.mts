// tools/derive-registry/derive-block-entities.mts
// PROTOTYPE: derive the entire block-entity render registry from Mojang's client.jar bytecode, with
// ZERO hardcoded Minecraft names. Run: npx tsx tools/derive-registry/derive-block-entities.mts [version]
//
// Chain (all parsed live from the jar — no bundled data, no hardcoded entity/class names):
//   BlockEntityRenderers.<clinit>  → type → renderer   (resolves each `Renderer::new` invokedynamic
//                                                        lambda through the BootstrapMethods table)
//   BlockEntityTypes.<clinit>      → type → its block list (the full block-entity set, incl. variants)
//   LayerDefinitions.createRoots() → ModelLayers.X → Model.createXxx   (the geometry-method table)
//   each renderer                  → its own create*Layer methods + the ModelLayers it bakes
//   ⇒ block entity → renderer → geometry method
//
// Proves the "registry-derivation half" of a fully data-driven system. The remaining pieces (not here)
// are layer disambiguation (single vs double chest, …), per-variant texture resolution (renderer /
// `Sheets` logic — the hard wall), and the colour data-component.
import { resolveClientJar, JarSource } from "../../src/assets/jarSource";

const VERSION = process.argv[2] ?? "26.2";
const MC = "net/minecraft/";

// ---- a richer class-file reader: full constant pool (with owners), BootstrapMethods, method code ---
function parseClass(bytes: Uint8Array) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const u1 = () => bytes[p++]!;
  const u2 = () => ((p += 2), dv.getUint16(p - 2));
  const u4 = () => ((p += 4), dv.getUint32(p - 4));
  if (u4() !== 0xcafebabe) throw new Error("not a class");
  u2();
  u2();
  const cpCount = u2();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous constant-pool entries
  const cp: any[] = new Array(cpCount);
  for (let i = 1; i < cpCount; i++) {
    const tag = u1();
    if (tag === 1) {
      const len = u2();
      cp[i] = { tag, str: new TextDecoder().decode(bytes.subarray(p, p + len)) };
      p += len;
    } else if (tag === 3) cp[i] = { tag, n: dv.getInt32(((p += 4), p - 4)) };
    else if (tag === 4) cp[i] = { tag, n: dv.getFloat32(((p += 4), p - 4)) };
    else if (tag === 5 || tag === 6) {
      cp[i] = { tag };
      p += 8;
      i++;
    } else if (tag === 7 || tag === 8 || tag === 16 || tag === 19 || tag === 20)
      cp[i] = { tag, ref: u2() };
    else if (tag === 9 || tag === 10 || tag === 11 || tag === 12 || tag === 17 || tag === 18)
      cp[i] = { tag, a: u2(), b: u2() };
    else if (tag === 15) cp[i] = { tag, kind: u1(), ref: u2() };
    else throw new Error("cp tag " + tag);
  }
  const utf8 = (i: number) => cp[i].str as string;
  const className = (i: number) => utf8(cp[i].ref);
  const member = (i: number) => ({
    owner: className(cp[i].a),
    name: utf8(cp[cp[i].b].a),
    desc: utf8(cp[cp[i].b].b),
  });
  const methodHandleClass = (i: number) => member(cp[i].ref).owner;

  u2();
  u2();
  u2();
  const ic = u2();
  p += ic * 2; // interfaces (NB: `p += u2()*2` clobbers u2()'s own advance)
  const skipAttrs = () => {
    const n = u2();
    for (let i = 0; i < n; i++) {
      u2();
      const L = u4();
      p += L;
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
  const mc = u2();
  for (let i = 0; i < mc; i++) {
    u2();
    const nameI = u2();
    u2();
    const ac = u2();
    let body: Uint8Array | null = null;
    for (let a = 0; a < ac; a++) {
      const an = u2();
      const L = u4();
      const end = p + L;
      if (utf8(an) === "Code") {
        u2();
        u2();
        const cl = u4();
        body = bytes.subarray(p, p + cl);
      }
      p = end;
    }
    if (body) code.set(utf8(nameI), body);
  }
  const bootstraps: { ref: number; args: number[] }[] = [];
  const nAttr = u2();
  for (let a = 0; a < nAttr; a++) {
    const an = u2();
    const L = u4();
    const end = p + L;
    if (utf8(an) === "BootstrapMethods") {
      const n = u2();
      for (let b = 0; b < n; b++) {
        const ref = u2();
        const na = u2();
        const args: number[] = [];
        for (let k = 0; k < na; k++) args.push(u2());
        bootstraps.push({ ref, args });
      }
    }
    p = end;
  }
  // invokedynamic → impl class: the 2nd bootstrap arg is the impl MethodHandle (LambdaMetafactory).
  const indyImplClass = (i: number) => methodHandleClass(bootstraps[cp[i].a].args[1]!);
  return { utf8, member, code, indyImplClass };
}

// fixed lengths of the opcodes we step over (others default to 1)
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
const walk = (body: Uint8Array, on: (op: number, dv: DataView, c: number) => void) => {
  const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
  let c = 0;
  while (c < body.length) {
    on(body[c]!, dv, c);
    c += OPLEN[body[c]!] ?? 1;
  }
};

async function main(): Promise<void> {
  const { url, size } = await resolveClientJar(VERSION);
  const jar = new JarSource(url, size);
  const get = async (p: string) => parseClass(await jar.classBytes(MC + p + ".class"));

  // 1) type → renderer (resolve each `Renderer::new` invokedynamic)
  const renderers = await get("client/renderer/blockentity/BlockEntityRenderers");
  const typeToRenderer: Record<string, string> = {};
  let lastType: string | null = null;
  walk(renderers.code.get("<clinit>")!, (op, dv, c) => {
    if (op === 0xb2) {
      const m = renderers.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("BlockEntityTypes")) lastType = m.name;
    } else if (op === 0xba && lastType) {
      try {
        typeToRenderer[lastType] = renderers
          .indyImplClass(dv.getUint16(c + 1))
          .split("/")
          .pop()!;
      } catch {
        /* lambda-registered (not a direct Renderer::new) — needs one more hop */
      }
      lastType = null;
    }
  });

  // 2) type → its blocks
  const types = await get("world/level/block/entity/BlockEntityTypes");
  const typeToBlocks: Record<string, string[]> = {};
  let blocks: string[] = [];
  walk(types.code.get("<clinit>")!, (op, dv, c) => {
    if (op === 0xb2) {
      const m = types.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("/Blocks")) blocks.push(m.name.toLowerCase());
    } else if (op === 0xb3) {
      const m = types.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("BlockEntityTypes")) {
        typeToBlocks[m.name] = blocks;
        blocks = [];
      }
    }
  });

  // 3) ModelLayers.X → model.createXxx
  const ld = await get("client/model/geom/LayerDefinitions");
  const layerMethod: Record<string, string> = {};
  let lastLayer: string | null = null;
  walk(ld.code.get("createRoots")!, (op, dv, c) => {
    if (op === 0xb2) {
      const m = ld.member(dv.getUint16(c + 1));
      if (m.owner.endsWith("/ModelLayers")) lastLayer = m.name;
    } else if (op === 0xb8) {
      const m = ld.member(dv.getUint16(c + 1));
      if (m.desc.endsWith("LayerDefinition;") && lastLayer) {
        layerMethod[lastLayer] = m.owner.split("/").pop() + "." + m.name;
        lastLayer = null;
      }
    }
  });

  // 4) renderer → its geometry (own create*Layer + the ModelLayers it bakes)
  const geomCache = new Map<string, string[]>();
  const rendererGeometry = async (name: string): Promise<string[]> => {
    if (geomCache.has(name)) return geomCache.get(name)!;
    let cls;
    try {
      cls = await get("client/renderer/blockentity/" + name);
    } catch {
      return ["(could not fetch renderer)"];
    }
    const found = new Set<string>();
    for (const m of cls.code.keys()) if (/^create\w*Layer$/.test(m)) found.add(name + "." + m);
    for (const body of cls.code.values())
      walk(body, (op, dv, c) => {
        if (op === 0xb2) {
          const m = cls!.member(dv.getUint16(c + 1));
          if (m.owner.endsWith("/ModelLayers") && layerMethod[m.name])
            found.add(layerMethod[m.name]);
        }
      });
    const out = [...found];
    geomCache.set(name, out);
    return out;
  };

  // combine + print
  console.log(`# block-entity registry derived from the ${VERSION} jar (zero hardcoded names)\n`);
  for (const [type, renderer] of Object.entries(typeToRenderer)) {
    if (renderer === "BlockEntityRenderers") continue; // lambda-registered; needs one more hop
    const geom = await rendererGeometry(renderer);
    const bl = typeToBlocks[type] ?? [];
    console.log(
      `${bl.slice(0, 4).join(", ")}${bl.length > 4 ? ` (+${bl.length - 4})` : ""}\n  → ${renderer} → ${geom.join(", ") || "(no layer found)"}\n`,
    );
  }
}

void main();
