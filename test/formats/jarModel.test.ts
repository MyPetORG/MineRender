import { describe, it, expect } from "vitest";
import {
  parseJavaClass,
  entityGroupsFromClass,
  transformOpsFromMethod,
  rootSetupOps,
} from "../../src/formats/jarModel";

// A SYNTHETIC fixture: a .class compiled from our OWN stub whose classes merely mimic the method
// names/signatures of Mojang's model builder (CubeListBuilder.texOffs/addBox, PartPose.offset). It
// contains NO Minecraft code. createBodyLayer() builds:
//   part "a": texOffs(0,0).addBox(1,2,3, 4,5,6)  @ PartPose.ZERO
//   part "b": texOffs(8,9).addBox(0,0,0, 2,2,2)  @ PartPose.offset(10,20,30)
const M_CLASS_B64 =
  "yv66vgAAAEUAOwoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWCgAIAAkHAAoMAAsADAEAAVABAARyb290AQAFKClMUDsIAA4BAAFhCgAQABEHABIMABMAFAEAAUIBAAZjcmVhdGUBAAUoKUxCOwoAEAAWDAAXABgBAAd0ZXhPZmZzAQAHKElJKUxCOwRAQAAABECAAAAEQKAAAARAwAAACgAQAB4MAB8AIAEABmFkZEJveAEACyhGRkZGRkYpTEI7CQAiACMHACQMACUAJgEABFBvc2UBAARaRVJPAQAGTFBvc2U7CgAIACgMACkAKgEAEWFkZE9yUmVwbGFjZUNoaWxkAQAgKExqYXZhL2xhbmcvU3RyaW5nO0xCO0xQb3NlOylMUDsIACwBAAFiBEEgAAAEQaAAAARB8AAACgAiADEMADIAMwEABm9mZnNldAEACyhGRkYpTFBvc2U7BwA1AQABTQEABENvZGUBAA9MaW5lTnVtYmVyVGFibGUBAA9jcmVhdGVCb2R5TGF5ZXIBAApTb3VyY2VGaWxlAQAGTS5qYXZhACEANAACAAAAAAACAAEABQAGAAEANgAAAB0AAQABAAAABSq3AAGxAAAAAQA3AAAABgABAAAACgAJADgABgABADYAAABrAAkAAQAAAEe4AAdLKhINuAAPAwO2ABUMDRIZEhoSGxIctgAdsgAhtgAnVyoSK7gADxAIEAm2ABULCwsNDQ22AB0SLRIuEi+4ADC2ACdXsQAAAAEANwAAABIABAAAAAwABAANACMADgBGAA8AAQA5AAAAAgA6";

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

describe("jarModel — geometry from .class bytecode", () => {
  it("reconstructs addBox boxes and applies PartPose.offset", () => {
    const cls = parseJavaClass(fromB64(M_CLASS_B64));
    const { groups } = entityGroupsFromClass(cls, "createBodyLayer");
    const cubes = groups.flatMap((g) => g.cubes);
    expect(cubes).toHaveLength(2);
    // part "a": PartPose.ZERO -> raw addBox values
    expect(cubes[0]!.origin).toEqual([1, 2, 3]);
    expect(cubes[0]!.size).toEqual([4, 5, 6]);
    // part "b": addBox(0,0,0) + PartPose.offset(10,20,30)
    expect(cubes[1]!.origin).toEqual([10, 20, 30]);
    expect(cubes[1]!.size).toEqual([2, 2, 2]);
    // a non-rotated layer collapses to a single main group
    expect(groups.filter((g) => g.rotation?.some((r) => r !== 0))).toHaveLength(0);
  });

  it("reads the named method's bytecode and the constant pool", () => {
    const cls = parseJavaClass(fromB64(M_CLASS_B64));
    expect(cls.methodCode("createBodyLayer")).not.toBeNull();
    expect(cls.methodCode("nonexistent")).toBeNull();
  });

  // createBodyLayer builds: addOrReplaceChild("a", create().texOffs(0,0).addBox(1,2,3,4,5,6, new
  // CD(0.5f)), P.ZERO). The trailing `new CD(0.5f)` is the `new X(args)` idiom (dup + void <init>);
  // a walker that skips dup or pushes a phantom <init> result desyncs the stack and mis-reads addBox.
  const DC_CLASS_B64 =
    "yv66vgAAAEUAOwoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQACTUQKAAcAAwoABwALDAAMAA0BAAdnZXRSb290AQAGKClMUEQ7CAAPAQABYQoAEQASBwATDAAUABUBAAFCAQAGY3JlYXRlAQAFKClMQjsKABEAFwwAGAAZAQAHdGV4T2ZmcwEAByhJSSlMQjsEQEAAAARAgAAABECgAAAEQMAAAAcAHwEAAkNEBD8AAAAKAB4AIgwABQAjAQAEKEYpVgoAEQAlDAAmACcBAAZhZGRCb3gBAA8oRkZGRkZGTENEOylMQjsJACkAKgcAKwwALAAtAQABUAEABFpFUk8BAANMUDsKAC8AMAcAMQwAMgAzAQACUEQBABFhZGRPclJlcGxhY2VDaGlsZAEAHihMamF2YS9sYW5nL1N0cmluZztMQjtMUDspTFBEOwcANQEAAkRDAQAEQ29kZQEAD0xpbmVOdW1iZXJUYWJsZQEAD2NyZWF0ZUJvZHlMYXllcgEAClNvdXJjZUZpbGUBAAdEQy5qYXZhACEANAACAAAAAAACAAEABQAGAAEANgAAAB0AAQABAAAABSq3AAGxAAAAAQA3AAAABgABAAAADAAJADgABgABADYAAABUAAwAAQAAADS7AAdZtwAJSyq2AAoSDrgAEAMDtgAWDA0SGhIbEhwSHbsAHlkSILcAIbYAJLIAKLYALlexAAAAAQA3AAAADgADAAAADgAIAA8AMwAQAAEAOQAAAAIAOg==";

  it("handles addBox with a trailing new CubeDeformation(f) (dup + void <init>)", () => {
    const cls = parseJavaClass(fromB64(DC_CLASS_B64));
    const cubes = entityGroupsFromClass(cls, "createBodyLayer").groups.flatMap((g) => g.cubes);
    expect(cubes).toHaveLength(1);
    expect(cubes[0]!.origin).toEqual([1, 2, 3]);
    expect(cubes[0]!.size).toEqual([4, 5, 6]); // depth 6 survives — the stack stayed in sync
  });

  // createBodyLayer: create().texOffs(0,0).mirror(true).addBox(1,2,3,4,5,6).mirror(false).addBox(7,8,9,2,2,2)
  const MR_CLASS_B64 =
    "yv66vgAAAEUAPAoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQACTUQKAAcAAwoABwALDAAMAA0BAAdnZXRSb290AQAGKClMUEQ7CAAPAQABYQoAEQASBwATDAAUABUBAAFCAQAGY3JlYXRlAQAFKClMQjsKABEAFwwAGAAZAQAHdGV4T2ZmcwEAByhJSSlMQjsKABEAGwwAHAAdAQAGbWlycm9yAQAGKFopTEI7BEBAAAAEQIAAAARAoAAABEDAAAAKABEAIwwAJAAlAQAGYWRkQm94AQALKEZGRkZGRilMQjsEQOAAAARBAAAABEEQAAAJACoAKwcALAwALQAuAQABUAEABFpFUk8BAANMUDsKADAAMQcAMgwAMwA0AQACUEQBABFhZGRPclJlcGxhY2VDaGlsZAEAHihMamF2YS9sYW5nL1N0cmluZztMQjtMUDspTFBEOwcANgEAAk1SAQAEQ29kZQEAD0xpbmVOdW1iZXJUYWJsZQEAD2NyZWF0ZUJvZHlMYXllcgEAClNvdXJjZUZpbGUBAAdNUi5qYXZhACEANQACAAAAAAACAAEABQAGAAEANwAAAB0AAQABAAAABSq3AAGxAAAAAQA4AAAABgABAAAACwAJADkABgABADcAAABnAAkAAQAAAD+7AAdZtwAJSyq2AAoSDrgAEAMDtgAWBLYAGgwNEh4SHxIgEiG2ACIDtgAaEiYSJxIoDQ0NtgAisgAptgAvV7EAAAABADgAAAAWAAUAAAANAAgADgAOAA8AOgAOAD4AEQABADoAAAACADs=";

  it("tracks .mirror(true/false) per box (left-side cubes get mirror, like the dragon head)", () => {
    const cls = parseJavaClass(fromB64(MR_CLASS_B64));
    const cubes = entityGroupsFromClass(cls, "createBodyLayer").groups.flatMap((g) => g.cubes);
    expect(cubes).toHaveLength(2);
    expect(cubes[0]!.mirror).toBe(true); // after mirror(true)
    expect(cubes[1]!.mirror).toBeUndefined(); // after mirror(false)
  });

  // createBodyLayer calls a static helper shell()->MeshDefinition that builds "base" (1,2,3), then
  // adds "head" (7,8,9 @ offset 0,12,0). Like the shulker, whose box drops the mob model's head.
  const HF_CLASS_B64 =
    "yv66vgAAAEUAQwoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQAOTWVzaERlZmluaXRpb24KAAcAAwoABwALDAAMAA0BAAdnZXRSb290AQAGKClMUEQ7CAAPAQAEYmFzZQoAEQASBwATDAAUABUBAAFCAQAGY3JlYXRlAQAFKClMQjsKABEAFwwAGAAZAQAHdGV4T2ZmcwEAByhJSSlMQjsEQEAAAARAgAAABECgAAAEQMAAAAoAEQAfDAAgACEBAAZhZGRCb3gBAAsoRkZGRkZGKUxCOwkAIwAkBwAlDAAmACcBAAFQAQAEWkVSTwEAA0xQOwoAKQAqBwArDAAsAC0BAAJQRAEAEWFkZE9yUmVwbGFjZUNoaWxkAQAeKExqYXZhL2xhbmcvU3RyaW5nO0xCO0xQOylMUEQ7CgAvADAHADEMADIAMwEAAkhGAQAFc2hlbGwBABIoKUxNZXNoRGVmaW5pdGlvbjsIADUBAARoZWFkBEDgAAAEQQAAAARBEAAABEFAAAAKACMAOwwAPAA9AQAGb2Zmc2V0AQAIKEZGRilMUDsBAARDb2RlAQAPTGluZU51bWJlclRhYmxlAQAPY3JlYXRlQm9keUxheWVyAQAKU291cmNlRmlsZQEAB0hGLmphdmEAIQAvAAIAAAAAAAMAAQAFAAYAAQA+AAAAHQABAAEAAAAFKrcAAbEAAAABAD8AAAAGAAEAAAALAAgAMgAzAAEAPgAAAEwACQABAAAALLsAB1m3AAlLKrYAChIOuAAQAwO2ABYMDRIaEhsSHBIdtgAesgAitgAoVyqwAAAAAQA/AAAADgADAAAADQAIAA4AKgAPAAkAQAAGAAEAPgAAAEoACQABAAAAKrgALksqtgAKEjS4ABADA7YAFhI2EjcSOA0NDbYAHgsSOQu4ADq2AChXsQAAAAEAPwAAAA4AAwAAABIABAATACkAFAABAEEAAAACAEI=";

  it("follows a static MeshDefinition helper for its cubes, and honours skipParts", () => {
    const cls = parseJavaClass(fromB64(HF_CLASS_B64));
    const all = entityGroupsFromClass(cls, "createBodyLayer").groups.flatMap((g) => g.cubes);
    expect(all.map((c) => c.origin)).toEqual([
      [1, 2, 3], // "base", built inside the followed helper
      [7, 20, 9], // "head", added after (offset 0,12,0)
    ]);
    const skipped = entityGroupsFromClass(cls, "createBodyLayer", { skipParts: ["head"] }).groups
      .flatMap((g) => g.cubes)
      .map((c) => c.origin);
    expect(skipped).toEqual([[1, 2, 3]]); // head dropped
  });

  // createSidesLayer builds one builder (addBox 1,2,3..) and places it twice — "a" at ZERO, "b"
  // rotated — like the decorated pot's single side builder placed at 4 rotations. Both must emit.
  const RB_CLASS_B64 =
    "yv66vgAAAEUAOwoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQAOTWVzaERlZmluaXRpb24KAAcAAwoABwALDAAMAA0BAAdnZXRSb290AQAGKClMUEQ7CgAPABAHABEMABIAEwEAAUIBAAZjcmVhdGUBAAUoKUxCOwoADwAVDAAWABcBAAd0ZXhPZmZzAQAHKElJKUxCOwRAQAAABECAAAAEQKAAAARAwAAACgAPAB0MAB4AHwEABmFkZEJveAEACyhGRkZGRkYpTEI7CAAhAQABYQkAIwAkBwAlDAAmACcBAAFQAQAEWkVSTwEAA0xQOwoAKQAqBwArDAAsAC0BAAJQRAEAEWFkZE9yUmVwbGFjZUNoaWxkAQAeKExqYXZhL2xhbmcvU3RyaW5nO0xCO0xQOylMUEQ7CAAvAQABYgoAIwAxDAAyADMBAAhyb3RhdGlvbgEACChGRkYpTFA7BwA1AQACUkIBAARDb2RlAQAPTGluZU51bWJlclRhYmxlAQAQY3JlYXRlU2lkZXNMYXllcgEAClNvdXJjZUZpbGUBAAdSQi5qYXZhACEANAACAAAAAAACAAEABQAGAAEANgAAAB0AAQABAAAABSq3AAGxAAAAAQA3AAAABgABAAAACwAJADgABgABADYAAABpAAcAAwAAAD27AAdZtwAJSyq2AApMuAAOAwO2ABQMDRIYEhkSGhIbtgAcTSsSICyyACK2AChXKxIuLAsLDLgAMLYAKFexAAAAAQA3AAAAGgAGAAAADQAIAA4ADQAPACMAEAAuABEAPAASAAEAOQAAAAIAOg==";

  it("re-emits a builder reused at multiple placements (decorated-pot side pattern)", () => {
    const cls = parseJavaClass(fromB64(RB_CLASS_B64));
    const groups = entityGroupsFromClass(cls, "createSidesLayer").groups;
    // "a" @ ZERO collapses into the main group; "b" @ rotation becomes its own rotated group — both
    // carry the one builder's box, proving the builder wasn't consumed by the first placement.
    expect(groups.flatMap((g) => g.cubes)).toHaveLength(2);
    expect(groups.some((g) => g.rotation?.some((r) => r !== 0))).toBe(true);
  });

  // createBodyLayer(boolean standing): adds "pole" only when standing, and a "bar" whose width is a
  // standing?10:20 ternary — like a banner's standing-vs-wall body. Branches keyed off a seeded param.
  const BR_CLASS_B64 =
    "yv66vgAAAEUAQAoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQAOTWVzaERlZmluaXRpb24KAAcAAwoABwALDAAMAA0BAAdnZXRSb290AQAGKClMUEQ7CAAPAQAEcG9sZQoAEQASBwATDAAUABUBAAFCAQAGY3JlYXRlAQAFKClMQjsKABEAFwwAGAAZAQAHdGV4T2ZmcwEAByhJSSlMQjsEQEAAAARAgAAABECgAAAEQMAAAAoAEQAfDAAgACEBAAZhZGRCb3gBAAsoRkZGRkZGKUxCOwkAIwAkBwAlDAAmACcBAAFQAQAEWkVSTwEAA0xQOwoAKQAqBwArDAAsAC0BAAJQRAEAEWFkZE9yUmVwbGFjZUNoaWxkAQAeKExqYXZhL2xhbmcvU3RyaW5nO0xCO0xQOylMUEQ7CAAvAQADYmFyBEDgAAAEQQAAAARBEAAABEEgAAAEQaAAAAcANgEAAkJSAQAEQ29kZQEAD0xpbmVOdW1iZXJUYWJsZQEAD2NyZWF0ZUJvZHlMYXllcgEABChaKVYBAA1TdGFja01hcFRhYmxlBwA9AQAQamF2YS9sYW5nL1N0cmluZwEAClNvdXJjZUZpbGUBAAdCUi5qYXZhACEANQACAAAAAAACAAEABQAGAAEANwAAAB0AAQABAAAABSq3AAGxAAAAAQA4AAAABgABAAAACwAJADkAOgABADcAAADLAAkAAwAAAFm7AAdZtwAJTCu2AApNGpkAIiwSDrgAEAMDtgAWDA0SGhIbEhwSHbYAHrIAIrYAKFcsEi64ABADA7YAFhIwEjESMhqZAAgSM6cABRI0DQ22AB6yACK2AChXsQAAAAIAOAAAABoABgAAAA0ACAAOAA0ADwARABAAMAASAFgAEwA7AAAAQAAD/QAwBwAHBwAp/wAZAAMBBwAHBwApAAYHACkHADwHABECAgL/AAEAAwEHAAcHACkABwcAKQcAPAcAEQICAgIAAQA+AAAAAgA/";

  it("picks a branch from a seeded boolean param (banner standing-vs-wall body)", () => {
    const cls = parseJavaClass(fromB64(BR_CLASS_B64));
    const standing = entityGroupsFromClass(cls, "createBodyLayer", { args: [1] }).groups.flatMap(
      (g) => g.cubes,
    );
    expect(standing.map((c) => c.origin)).toEqual([
      [1, 2, 3], // "pole" included when standing
      [7, 8, 9], // "bar"
    ]);
    expect(standing[1]!.size).toEqual([10, 2, 2]); // standing?10:20 -> 10

    const wall = entityGroupsFromClass(cls, "createBodyLayer", { args: [0] }).groups.flatMap(
      (g) => g.cubes,
    );
    expect(wall.map((c) => c.origin)).toEqual([[7, 8, 9]]); // pole skipped
    expect(wall[0]!.size).toEqual([20, 2, 2]); // ternary -> 20
  });
});

// Synthetic fixture: createTransform = new Mat().translation(0.5,0,0.5).rotate(null).scale(-1,-1,1);
// setupAnim sets this.root.y = 0 and this.root.zRot = (float)Math.PI. Mat/Part are our own stubs.
const TX_CLASS_B64 =
  "yv66vgAAAEUAMAoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQAEUGFydAoABwADCQALAAwHAA0MAA4ADwEAAlRYAQAEcm9vdAEABkxQYXJ0OwcAEQEAA01hdAoAEAADBD8AAAAKABAAFQwAFgAXAQALdHJhbnNsYXRpb24BAAooRkZGKUxNYXQ7CgAQABkMABoAGwEABnJvdGF0ZQEAGShMamF2YS9sYW5nL09iamVjdDspTE1hdDsEv4AAAAoAEAAeDAAfABcBAAVzY2FsZQkABwAhDAAiACMBAAF5AQABRgcAJQEADmphdmEvbGFuZy9NYXRoBEBJD9sJAAcAKAwAKQAjAQAEelJvdAEABENvZGUBAA9MaW5lTnVtYmVyVGFibGUBAA9jcmVhdGVUcmFuc2Zvcm0BAAlzZXR1cEFuaW0BAApTb3VyY2VGaWxlAQAHVFguamF2YQAhAAsAAgAAAAEABAAOAA8AAAADAAEABQAGAAEAKgAAACwAAwABAAAAECq3AAEquwAHWbcACbUACrEAAAABACsAAAAKAAIAAAAJAAQACgAJACwABgABACoAAAA5AAQAAAAAAB27ABBZtwASEhMLEhO2ABQBtgAYEhwSHAy2AB1XsQAAAAEAKwAAAAoAAgAAAAwAHAANAAEALQAGAAEAKgAAADIAAgABAAAAEiq0AAoLtQAgKrQAChImtQAnsQAAAAEAKwAAAA4AAwAAAA8ACAAQABEAEQABAC4AAAACAC8=";

describe("jarModel — transforms from renderer bytecode", () => {
  it("extracts a Matrix4f translate/scale chain (16-unit space), skipping rotate()", () => {
    const cls = parseJavaClass(fromB64(TX_CLASS_B64));
    expect(transformOpsFromMethod(cls, "createTransform")).toEqual([
      ["t", 8, 0, 8],
      ["s", -1, -1, 1],
    ]);
  });

  it("recovers a root.zRot = PI flip from setupAnim (180° about Z == scale -1,-1,1)", () => {
    const cls = parseJavaClass(fromB64(TX_CLASS_B64));
    expect(rootSetupOps(cls, "setupAnim")).toEqual([["s", -1, -1, 1]]);
  });

  // modelTransformation builds new Xf(T, null, S, null) from static Vector3f fields T=(0.5,0,0.5),
  // S=(0.6666667,-,-) — the banner's Transformation-constructor + static-field pattern.
  const TF_CLASS_B64 =
    "yv66vgAAAEUAJAoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQACWGYJAAoACwcADAwADQAOAQACVEYBAAFUAQAFTFZlYzsJAAoAEAwAEQAOAQABUwoABwATDAAFABQBADEoTFZlYztMamF2YS9sYW5nL09iamVjdDtMVmVjO0xqYXZhL2xhbmcvT2JqZWN0OylWBwAWAQADVmVjBD8AAAAKABUAGQwABQAaAQAGKEZGRilWBD8qqqsEvyqqqwEABENvZGUBAA9MaW5lTnVtYmVyVGFibGUBABNtb2RlbFRyYW5zZm9ybWF0aW9uAQAHKEYpTFhmOwEACDxjbGluaXQ+AQAKU291cmNlRmlsZQEAB1RGLmphdmEAIQAKAAIAAAACABgADQAOAAAAGAARAA4AAAADAAEABQAGAAEAHQAAAB0AAQABAAAABSq3AAGxAAAAAQAeAAAABgABAAAABQAIAB8AIAABAB0AAAAoAAYAAQAAABC7AAdZsgAJAbIADwG3ABKwAAAAAQAeAAAABgABAAAACQAIACEABgABAB0AAAA8AAUAAAAAACC7ABVZEhcLEhe3ABizAAm7ABVZEhsSHBIctwAYswAPsQAAAAEAHgAAAAoAAgAAAAYADwAHAAEAIgAAAAIAIw==";

  it("recovers translate+scale from a Transformation built with static Vector3f fields (banner)", () => {
    const cls = parseJavaClass(fromB64(TF_CLASS_B64));
    expect(transformOpsFromMethod(cls, "modelTransformation")).toEqual([
      ["t", 8, 0, 8], // T=(0.5,0,0.5) -> 16-unit space
      ["s", 0.66667, -0.66667, -0.66667], // S, rotation skipped
    ]);
  });
});
