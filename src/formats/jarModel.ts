// src/formats/jarModel.ts
// Reconstruct block-entity geometry from Minecraft's COMPILED client (.class bytecode), at runtime —
// so MineRender never bundles or hosts Mojang-derived geometry. The shapes live only in the client's
// Java (as `CubeListBuilder.texOffs(u,v).addBox(x,y,z,w,h,d)` chains inside `createXxxLayer` methods);
// this parses the class constant pool, finds that method's bytecode, and walks it with a small value
// stack to recover the same boxes the offline extractor (tools/extract-tile-entities) produces from
// source. The jar itself is fetched from Mojang's CDN by the user's browser (see jarSource.ts).

import type { EntityGroup, EntityCube } from "./entity";

interface CpEntry {
  tag: number;
  str?: string;
  num?: number;
  ref?: number;
  a?: number;
  b?: number;
}

/** Parsed constant pool + the ability to read a named method's bytecode. */
export interface JavaClass {
  utf8(i: number): string;
  /** Resolve a Methodref/InterfaceMethodref/Fieldref index → its { name, descriptor }. */
  member(i: number): { name: string; desc: string };
  /** ldc/ldc_w constant value: number for Integer/Float, string for String, else undefined. */
  ldc(i: number): number | string | undefined;
  /** The Code attribute bytecode of a static method by name, or null. */
  methodCode(name: string): Uint8Array | null;
}

export function parseJavaClass(bytes: Uint8Array): JavaClass {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const u1 = () => bytes[p++]!;
  const u2 = () => ((p += 2), dv.getUint16(p - 2));
  const u4 = () => ((p += 4), dv.getUint32(p - 4));

  if (u4() !== 0xcafebabe) throw new Error("not a Java class file");
  u2(); // minor
  u2(); // major
  const cpCount = u2();
  const cp: CpEntry[] = new Array(cpCount);
  for (let i = 1; i < cpCount; i++) {
    const tag = u1();
    if (tag === 1) {
      const len = u2();
      cp[i] = { tag, str: new TextDecoder().decode(bytes.subarray(p, p + len)) };
      p += len;
    } else if (tag === 3) {
      cp[i] = { tag, num: dv.getInt32(((p += 4), p - 4)) };
    } else if (tag === 4) {
      cp[i] = { tag, num: dv.getFloat32(((p += 4), p - 4)) };
    } else if (tag === 5 || tag === 6) {
      cp[i] = { tag };
      p += 8;
      i++; // long/double occupy two slots
    } else if (tag === 7 || tag === 8 || tag === 16 || tag === 19 || tag === 20) {
      cp[i] = { tag, ref: u2() };
    } else if (tag === 9 || tag === 10 || tag === 11 || tag === 12 || tag === 17 || tag === 18) {
      cp[i] = { tag, a: u2(), b: u2() };
    } else if (tag === 15) {
      cp[i] = { tag };
      p += 3;
    } else {
      throw new Error(`unknown constant-pool tag ${tag}`);
    }
  }
  const utf8 = (i: number) => cp[i]!.str!;
  const member = (i: number) => {
    const m = cp[i]!;
    const nt = cp[m.b!]!;
    return { name: utf8(nt.a!), desc: utf8(nt.b!) };
  };
  const ldc = (i: number): number | string | undefined => {
    const e = cp[i]!;
    if (e.tag === 3 || e.tag === 4) return e.num;
    if (e.tag === 8) return utf8(e.ref!);
    return undefined;
  };

  u2(); // access flags
  u2(); // this class
  u2(); // super class
  const ifaceCount = u2();
  p += ifaceCount * 2; // interfaces (NB: `p += u2()*2` would clobber u2()'s own advance of p)
  const skipAttrs = () => {
    const n = u2();
    for (let i = 0; i < n; i++) {
      u2();
      const len = u4(); // NB: `p += u4()` would clobber u4()'s own advance of p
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
  const codeByMethod = new Map<string, Uint8Array>();
  const mCount = u2();
  for (let i = 0; i < mCount; i++) {
    u2();
    const nameI = u2();
    u2();
    const aCount = u2();
    let code: Uint8Array | null = null;
    for (let a = 0; a < aCount; a++) {
      const an = u2();
      const len = u4();
      const end = p + len;
      if (utf8(an) === "Code") {
        u2(); // max_stack
        u2(); // max_locals
        const cl = u4();
        code = bytes.subarray(p, p + cl);
      }
      p = end;
    }
    if (code) {
      // Keep the longest body per name, so a synthetic bridge (e.g. setupAnim(Object) delegating to
      // setupAnim(Unit)) doesn't shadow the real method.
      const name = utf8(nameI);
      const prev = codeByMethod.get(name);
      if (!prev || code.length > prev.length) codeByMethod.set(name, code);
    }
  }

  return { utf8, member, ldc, methodCode: (name) => codeByMethod.get(name) ?? null };
}

// Fixed lengths of the bytecode ops we may step over (others default to 1). Model-builder methods are
// straight-line, so no tableswitch/lookupswitch/wide handling is needed.
const OP_LEN: Record<number, number> = {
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
};

/** Number of argument slots in a method descriptor `(...)ret` (longs/doubles counted as one). */
function argCount(desc: string): number {
  let n = 0;
  let i = 1;
  while (desc[i] !== ")") {
    while (desc[i] === "[") i++;
    if (desc[i] === "L") {
      while (desc[i] !== ";") i++;
      i++;
    } else i++;
    n++;
  }
  return n;
}

const f = (x: number) => (Number.isInteger(x) ? x : Math.round(x * 1e5) / 1e5);

/** Minecraft ModelPart.Cube unwrap, in MineRender face keys (matches tools/extract-tile-entities). */
function faceUvs(u: number, v: number, w: number, h: number, d: number): EntityCube["uv"] {
  const A = u,
    B = u + d,
    C = u + d + w,
    D = u + d + 2 * w,
    E = u + d + w + d,
    F = u + d + w + d + w;
  const P = v,
    Q = v + d,
    R = v + d + h;
  const r = (n: number[]): [number, number, number, number] =>
    n.map(f) as [number, number, number, number];
  return {
    left: r([C, Q, E, R]),
    right: r([A, Q, B, R]),
    top: r([C, P, D, Q]),
    bottom: r([B, P, C, Q]),
    front: r([E, Q, F, R]),
    back: r([B, Q, C, R]),
  };
}

type Pose = { off: [number, number, number]; rot: [number, number, number]; scale: number };
type Part = { off: [number, number, number]; scale: number };
type RawCube = {
  o: [number, number, number];
  s: [number, number, number];
  tex: [number, number];
  mirror?: boolean;
};
// A CubeListBuilder carries its own accumulated boxes + current texOffs/mirror state, so a builder
// stored in a local and reused (e.g. the decorated pot's one side builder placed at 4 rotations)
// re-emits its boxes for each addOrReplaceChild.
type Builder = { cubes: RawCube[]; tex: [number, number]; mirror: boolean };
type Val =
  | number
  | string
  | { ref: "part"; part: Part }
  | { ref: "pose"; pose: Pose }
  | { ref: "builder"; builder: Builder }
  | { ref: "obj" };

const isNum = (v: Val): v is number => typeof v === "number";

/**
 * Walk a `createXxxLayer` method's bytecode and rebuild its geometry. Non-rotated parts bake their
 * accumulated offset+scale into axis-aligned boxes (one main group); a part with a PartPose rotation
 * becomes its own group {pivot, rotation}. Mirrors the offline extractor's output shape.
 */
export function entityGroupsFromClass(
  cls: JavaClass,
  method: string,
  opts?: { skipParts?: string[]; args?: number[] },
): { groups: EntityGroup[]; size: [number, number] } {
  const skip = new Set(opts?.skipParts ?? []);
  const mainCubes: EntityCube[] = [];
  const groups: EntityGroup[] = [];

  const emit = (raw: RawCube[], part: Part, rot: [number, number, number]) => {
    const cubes: EntityCube[] = raw.map((rc) => ({
      origin: rc.o.map((c, i) => f(part.off[i]! + part.scale * c)) as [number, number, number],
      size: rc.s.map((c) => f(c * part.scale)) as [number, number, number],
      uv: faceUvs(rc.tex[0], rc.tex[1], rc.s[0], rc.s[1], rc.s[2]),
      ...(rc.mirror ? { mirror: true } : {}),
    }));
    if (rot.some((r) => Math.abs(r) > 1e-6)) {
      groups.push({ name: `g${groups.length}`, pivot: part.off, rotation: rot, cubes });
    } else {
      mainCubes.push(...cubes);
    }
  };

  // Walk a method's bytecode, emitting its cubes into the shared accumulators. Recurses into
  // same-class static helpers that build a MeshDefinition (e.g. ShulkerModel.createShellMesh builds
  // the base+lid that createBodyLayer then extends with the head).
  const walk = (methodName: string, seen: Set<string>, args?: number[]): void => {
    const code = cls.methodCode(methodName);
    if (!code || seen.has(methodName)) return;
    seen.add(methodName);
    const cdv = new DataView(code.buffer, code.byteOffset, code.byteLength);
    const stack: Val[] = [];
    const locals = new Map<number, Val>();
    // Seed method parameters (e.g. a banner's standing/wall boolean) so int-branch ops can pick a path.
    (args ?? []).forEach((a, i) => locals.set(i, a));

    let c = 0;
    while (c < code.length) {
      const op = code[c]!;
      let pushV: Val = { ref: "obj" };
      if (op === 0x0b) pushV = 0;
      else if (op === 0x0c) pushV = 1;
      else if (op === 0x0d)
        pushV = 2; // fconst_0/1/2
      else if (op >= 0x02 && op <= 0x08)
        pushV = op - 0x03; // iconst_m1..5
      else if (op === 0x10)
        pushV = cdv.getInt8(c + 1); // bipush
      else if (op === 0x11)
        pushV = cdv.getInt16(c + 1); // sipush
      else if (op === 0x12)
        pushV = cls.ldc(code[c + 1]!) ?? { ref: "obj" }; // ldc
      else if (op === 0x13)
        pushV = cls.ldc(cdv.getUint16(c + 1)) ?? { ref: "obj" }; // ldc_w
      else if (op >= 0x2a && op <= 0x2d)
        pushV = locals.get(op - 0x2a) ?? { ref: "obj" }; // aload_0..3
      else if (op === 0x19)
        pushV = locals.get(code[c + 1]!) ?? { ref: "obj" }; // aload
      else if (op >= 0x1a && op <= 0x1d)
        pushV = locals.get(op - 0x1a) ?? { ref: "obj" }; // iload_0..3 (e.g. a boolean param)
      else if (op === 0x15)
        pushV = locals.get(code[c + 1]!) ?? { ref: "obj" }; // iload
      else if (op === 0x3a || (op >= 0x4b && op <= 0x4e)) {
        // astore / astore_0..3 — keep the stored value (a part or a reusable builder) by local index
        const n = op === 0x3a ? code[c + 1]! : op - 0x4b;
        locals.set(n, stack.pop() ?? { ref: "obj" });
        c += OP_LEN[op] ?? 1;
        continue;
      } else if (op === 0xa7) {
        c += cdv.getInt16(c + 1); // goto (signed offset)
        continue;
      } else if (op === 0x99 || op === 0x9a) {
        // ifeq / ifne on an int (a seeded boolean param) — pick the branch instead of walking both
        const v = stack.pop();
        const jump = op === 0x99 ? v === 0 : typeof v === "number" && v !== 0;
        c += jump ? cdv.getInt16(c + 1) : 3;
        continue;
      } else if (op === 0x59) {
        // dup — duplicate the stack top. Used by the `new X(args)` idiom (e.g. addBox's trailing
        // `new CubeDeformation(f)`); without it the constructor sequence desyncs the value stack.
        pushV = stack[stack.length - 1] ?? { ref: "obj" };
      } else if (op === 0xb2) {
        // getstatic — PartPose.ZERO surfaces as a zero pose; other statics are opaque objs
        const name = cls.member(cdv.getUint16(c + 1)).name;
        pushV =
          name === "ZERO"
            ? { ref: "pose", pose: { off: [0, 0, 0], rot: [0, 0, 0], scale: 1 } }
            : { ref: "obj" };
      } else if (op >= 0xb6 && op <= 0xb9) {
        const { name, desc } = cls.member(cdv.getUint16(c + 1));
        // Helper-following: a same-class static that returns a MeshDefinition builds part of the model
        // (the rest is composed onto it). Walk it for its cubes, leaving a mesh marker behind.
        if (op === 0xb8 && desc.endsWith("MeshDefinition;") && cls.methodCode(name)) {
          stack.splice(stack.length - argCount(desc), argCount(desc));
          walk(name, seen);
          stack.push({ ref: "obj" });
          c += OP_LEN[op] ?? 1;
          continue;
        }
        const k = argCount(desc) + (op === 0xb8 ? 0 : 1); // + receiver unless invokestatic
        const args = stack.splice(stack.length - k, k);
        const recv = op === 0xb8 ? undefined : args.shift();
        const nums = args.filter(isNum);
        const recvBuilder =
          recv && typeof recv === "object" && recv.ref === "builder" ? recv.builder : undefined;
        if (name === "create") {
          pushV = { ref: "builder", builder: { cubes: [], tex: [0, 0], mirror: false } };
        } else if (name === "texOffs") {
          if (recvBuilder) recvBuilder.tex = [nums[0]!, nums[1]!];
          pushV = recv ?? { ref: "obj" };
        } else if (name === "mirror") {
          // mirror() == mirror(true); mirror(Z) takes a boolean (int 0/1) — reflects boxes' U
          if (recvBuilder) recvBuilder.mirror = nums.length === 0 ? true : nums[0] === 1;
          pushV = recv ?? { ref: "obj" };
        } else if (name === "addBox") {
          if (recvBuilder) {
            const [x, y, z, w, h, d] = nums;
            const boxTex: [number, number] =
              nums.length >= 8 ? [nums[6]!, nums[7]!] : recvBuilder.tex;
            recvBuilder.cubes.push({
              o: [x!, y!, z!],
              s: [w!, h!, d!],
              tex: boxTex,
              mirror: recvBuilder.mirror,
            });
          }
          pushV = recv ?? { ref: "obj" };
        } else if (name === "offset" || name === "offsetAndRotation" || name === "rotation") {
          const off: [number, number, number] =
            name === "rotation" ? [0, 0, 0] : [nums[0]!, nums[1]!, nums[2]!];
          const rb = name === "rotation" ? 0 : 3;
          const rot: [number, number, number] =
            name === "offset" ? [0, 0, 0] : [nums[rb]!, nums[rb + 1]!, nums[rb + 2]!];
          pushV = { ref: "pose", pose: { off, rot, scale: 1 } };
        } else if (name === "scaled" && recv && typeof recv === "object" && recv.ref === "pose") {
          pushV = { ref: "pose", pose: { ...recv.pose, scale: nums[0]! } };
        } else if (name === "getRoot") {
          pushV = { ref: "part", part: { off: [0, 0, 0], scale: 1 } };
        } else if (name === "addOrReplaceChild") {
          const childName = typeof args[0] === "string" ? args[0] : undefined;
          const parent: Part =
            recv && typeof recv === "object" && recv.ref === "part"
              ? recv.part
              : { off: [0, 0, 0], scale: 1 };
          const builder = args.find(
            (a): a is { ref: "builder"; builder: Builder } =>
              typeof a === "object" && a.ref === "builder",
          );
          const pose = (
            args.find((a) => typeof a === "object" && a.ref === "pose") as
              | { pose: Pose }
              | undefined
          )?.pose ?? { off: [0, 0, 0], rot: [0, 0, 0], scale: 1 };
          const off = parent.off.map((o, i) => o + parent.scale * pose.off[i]!) as [
            number,
            number,
            number,
          ];
          const scale = parent.scale * pose.scale;
          // skipParts (e.g. the shulker box drops the mob model's "head") — keep the part as a nesting
          // parent for children, but don't emit its own boxes. The builder's cubes are NOT consumed,
          // so a builder reused at several poses (the decorated pot's 4 sides) re-emits each time.
          if (builder && !(childName && skip.has(childName))) {
            emit(builder.builder.cubes, { off, scale }, pose.rot);
          }
          pushV = { ref: "part", part: { off, scale } };
        } else {
          pushV = { ref: "obj" };
        }
        // A void call (e.g. a constructor `<init>(...)V`) leaves nothing on the stack — the duped
        // ref is the expression's value. Pushing a phantom result here would desync the stack.
        if (!desc.endsWith(")V")) stack.push(pushV);
        c += OP_LEN[op] ?? 1;
        continue;
      }
      stack.push(pushV);
      c += OP_LEN[op] ?? 1;
    }
  };

  if (!cls.methodCode(method)) throw new Error(`method ${method} not found`);
  walk(method, new Set(), opts?.args);

  const groupsOut: EntityGroup[] = [];
  if (mainCubes.length) groupsOut.push({ name: "main", pivot: [0, 0, 0], cubes: mainCubes });
  groupsOut.push(...groups);

  // Texture size: LayerDefinition.create(mesh, w, h) — read from a sibling const if present; the
  // renderer normalises UVs by the actual texture at draw time, so 64×64 is a safe default.
  return { groups: groupsOut, size: [64, 64] };
}

export type TransformOp = ["t", number, number, number] | ["s", number, number, number];
type Vec3 = [number, number, number];

/**
 * Resolve a class's static `Vector3f` constant fields (set in `<clinit>` as `new Vector3f(x,y,z)`),
 * e.g. BannerRenderer's MODEL_TRANSLATION / MODEL_SCALE. Maps field name → [x, y, z].
 */
function staticVectors(cls: JavaClass): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  const code = cls.methodCode("<clinit>");
  if (!code) return out;
  const cdv = new DataView(code.buffer, code.byteOffset, code.byteLength);
  const stack: (number | null)[] = [];
  let lastVec: Vec3 | null = null;
  let c = 0;
  while (c < code.length) {
    const op = code[c]!;
    let pushV: number | null = null;
    if (op === 0x0b) pushV = 0;
    else if (op === 0x0c) pushV = 1;
    else if (op === 0x0d) pushV = 2;
    else if (op >= 0x02 && op <= 0x08) pushV = op - 0x03;
    else if (op === 0x10) pushV = cdv.getInt8(c + 1);
    else if (op === 0x11) pushV = cdv.getInt16(c + 1);
    else if (op === 0x12) pushV = numOrNull(cls.ldc(code[c + 1]!));
    else if (op === 0x13) pushV = numOrNull(cls.ldc(cdv.getUint16(c + 1)));
    else if (op === 0xb7) {
      // invokespecial — a Vector3f(x,y,z) constructor captures the last three floats as a vector
      const { name, desc } = cls.member(cdv.getUint16(c + 1));
      const args = stack.splice(stack.length - (argCount(desc) + 1));
      const nums = args.filter((x): x is number => typeof x === "number");
      if (name === "<init>" && nums.length >= 3) lastVec = [nums[0]!, nums[1]!, nums[2]!];
      c += OP_LEN[op] ?? 1;
      continue;
    } else if (op === 0xb3) {
      // putstatic — assign the just-built vector to its field
      const fieldName = cls.member(cdv.getUint16(c + 1)).name;
      if (lastVec) out.set(fieldName, lastVec);
      lastVec = null;
      stack.pop();
      c += OP_LEN[op] ?? 1;
      continue;
    }
    stack.push(pushV);
    c += OP_LEN[op] ?? 1;
  }
  return out;
}

const numOrNull = (v: number | string | undefined): number | null =>
  typeof v === "number" ? v : null;

/**
 * Walk a renderer method that builds a placement transform and recover its translate/scale ops in
 * MineRender form — translations scaled to 16-unit block space, facing `rotate(...)` skipped. Handles
 * both a `Matrix4f` chain (`new Matrix4f().translation(0.5,0,0.5)...scale(-1,-1,1)`, e.g. the skull)
 * and a `new Transformation(translationVec, rot, scaleVec, rot)` built from static Vector3f fields
 * (e.g. the banner). Transforms are Mojang's placement design, recovered at runtime, never stored.
 */
export function transformOpsFromMethod(cls: JavaClass, method: string): TransformOp[] {
  const code = cls.methodCode(method);
  if (!code) throw new Error(`method ${method} not found`);
  const vectors = staticVectors(cls);
  const cdv = new DataView(code.buffer, code.byteOffset, code.byteLength);
  const stack: (number | Vec3 | null)[] = [];
  const ops: TransformOp[] = [];
  const isNumber = (x: number | Vec3 | null): x is number => typeof x === "number";
  const isVec = (x: number | Vec3 | null): x is Vec3 => Array.isArray(x);
  let c = 0;
  while (c < code.length) {
    const op = code[c]!;
    if ((op >= 0x74 && op <= 0x77) || (op >= 0x85 && op <= 0x93)) {
      c += 1; // ineg/lneg/fneg/dneg + numeric conversions: net-zero, leave the (untracked) value
      continue;
    }
    let pushV: number | Vec3 | null = null;
    if (op === 0x0b) pushV = 0;
    else if (op === 0x0c) pushV = 1;
    else if (op === 0x0d) pushV = 2;
    else if (op >= 0x02 && op <= 0x08) pushV = op - 0x03;
    else if (op === 0x10) pushV = cdv.getInt8(c + 1);
    else if (op === 0x11) pushV = cdv.getInt16(c + 1);
    else if (op === 0x12) pushV = numOrNull(cls.ldc(code[c + 1]!));
    else if (op === 0x13) pushV = numOrNull(cls.ldc(cdv.getUint16(c + 1)));
    else if (op === 0xb2)
      pushV = vectors.get(cls.member(cdv.getUint16(c + 1)).name) ?? null; // getstatic
    else if (op >= 0xb6 && op <= 0xb9) {
      const { name, desc } = cls.member(cdv.getUint16(c + 1));
      const k = argCount(desc) + (op === 0xb8 ? 0 : 1);
      const args = stack.splice(stack.length - k, k);
      if (op !== 0xb8) args.shift(); // drop the receiver (the Matrix4f / new Transformation)
      const nums = args.filter(isNumber);
      const vecs = args.filter(isVec);
      if ((name === "translation" || name === "translate") && nums.length >= 3) {
        ops.push(["t", f(nums[0]! * 16), f(nums[1]! * 16), f(nums[2]! * 16)]);
      } else if (name === "scale" && nums.length >= 3) {
        ops.push(["s", f(nums[0]!), f(nums[1]!), f(nums[2]!)]);
      } else if (name === "<init>" && vecs.length >= 2) {
        // new Transformation(translationVec, rotation, scaleVec, rotation)
        const [t, s] = vecs;
        ops.push(["t", f(t![0] * 16), f(t![1] * 16), f(t![2] * 16)]);
        ops.push(["s", f(s![0]), f(s![1]), f(s![2])]);
      } // rotate(...) and everything else: skip
      stack.push(null); // the returned value isn't a number/vector we track
      c += OP_LEN[op] ?? 1;
      continue;
    }
    stack.push(pushV);
    c += OP_LEN[op] ?? 1;
  }
  return ops;
}

const PI = Math.PI;

/**
 * Recover transform ops a model imposes in its `setupAnim` via constant field writes on the root part
 * (e.g. the copper golem statue's `this.root.zRot = (float)Math.PI` — the entity flip). A rotation of
 * ±π about an axis equals a 180° flip = a `scale` of -1 on the other two axes; a constant root
 * position write becomes a translate (16-unit space).
 */
export function rootSetupOps(cls: JavaClass, method = "setupAnim"): TransformOp[] {
  const code = cls.methodCode(method);
  if (!code) return [];
  const cdv = new DataView(code.buffer, code.byteOffset, code.byteLength);
  const ops: TransformOp[] = [];
  const stack: ({ field: string } | number | null)[] = [];
  let c = 0;
  while (c < code.length) {
    const op = code[c]!;
    if (op >= 0x85 && op <= 0x93) {
      c += 1; // numeric conversions (i2f/d2f/…): leave the value unchanged for our purposes
      continue;
    }
    let pushV: { field: string } | number | null = null;
    if (op === 0x0b) pushV = 0;
    else if (op === 0x0c) pushV = 1;
    else if (op === 0x0d) pushV = 2;
    else if (op >= 0x02 && op <= 0x08) pushV = op - 0x03;
    else if (op === 0x10) pushV = cdv.getInt8(c + 1);
    else if (op === 0x11) pushV = cdv.getInt16(c + 1);
    else if (op === 0x12) {
      const v = cls.ldc(code[c + 1]!);
      pushV = typeof v === "number" ? v : null;
    } else if (op === 0x13) {
      const v = cls.ldc(cdv.getUint16(c + 1));
      pushV = typeof v === "number" ? v : null;
    } else if (op === 0xb2) {
      pushV = cls.member(cdv.getUint16(c + 1)).name === "PI" ? PI : null; // getstatic Math.PI
    } else if (op === 0xb4) {
      // getfield: pop the receiver, push the field name marker
      stack.pop();
      pushV = { field: cls.member(cdv.getUint16(c + 1)).name };
    } else if (op === 0xb5) {
      // putfield <field> = value: pop value + the part ref it's written on
      const field = cls.member(cdv.getUint16(c + 1)).name;
      const value = stack.pop();
      const ref = stack.pop();
      const onRoot = ref && typeof ref === "object" && ref.field === "root";
      if (onRoot && typeof value === "number") {
        const isPi = Math.abs(Math.abs(value) - PI) < 0.01;
        if (field === "zRot" && isPi) ops.push(["s", -1, -1, 1]);
        else if (field === "xRot" && isPi) ops.push(["s", 1, -1, -1]);
        else if (field === "yRot" && isPi) ops.push(["s", -1, 1, -1]);
        else if ((field === "x" || field === "y" || field === "z") && value !== 0)
          ops.push([
            "t",
            field === "x" ? value : 0,
            field === "y" ? value : 0,
            field === "z" ? value : 0,
          ]);
      }
      c += 3;
      continue;
    } else if (op >= 0xb6 && op <= 0xb9) {
      const { desc } = cls.member(cdv.getUint16(c + 1));
      stack.splice(stack.length - (argCount(desc) + (op === 0xb8 ? 0 : 1)));
      pushV = null;
    }
    stack.push(pushV);
    c += OP_LEN[op] ?? 1;
  }
  return ops;
}
