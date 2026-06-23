import { describe, it, expect } from "vitest";
import { deriveBlockEntities, type ClassReader } from "../../src/assets/deriveBlockEntities";

// SYNTHETIC stubs compiled from our OWN minimal Java (NO Minecraft code) that mimic ONLY the bytecode
// shapes deriveBlockEntities reads — see tools/derive-registry/test-stubs for the sources:
//   BlockEntityRenderers.<clinit>:  register(BlockEntityTypes.CHEST, ChestRenderer::new)  [invokedynamic]
//   BlockEntityTypes.<clinit>:      CHEST = register(Blocks.CHEST)
//   LayerDefinitions.createRoots(): put(ModelLayers.CHEST, ChestModel.createBodyLayer())
//   ChestRenderer:                  bakes ModelLayers.CHEST in its SECOND constructor (allBodies
//                                   regression); static init = SpriteMapper.defaultNamespaceApply("chest/normal")
const FIXTURES: Record<string, string> = {
  "net/minecraft/client/model/geom/LayerDefinitions.class":
    "yv66vgAAAEUAJgoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQARamF2YS91dGlsL0hhc2hNYXAKAAcAAwkACwAMBwANDAAOAA8BACtuZXQvbWluZWNyYWZ0L2NsaWVudC9tb2RlbC9nZW9tL01vZGVsTGF5ZXJzAQAFQ0hFU1QBABJMamF2YS9sYW5nL09iamVjdDsKABEAEgcAEwwAFAAVAQAybmV0L21pbmVjcmFmdC9jbGllbnQvbW9kZWwvb2JqZWN0L2NoZXN0L0NoZXN0TW9kZWwBAA9jcmVhdGVCb2R5TGF5ZXIBADwoKUxuZXQvbWluZWNyYWZ0L2NsaWVudC9tb2RlbC9nZW9tL2J1aWxkZXJzL0xheWVyRGVmaW5pdGlvbjsLABcAGAcAGQwAGgAbAQANamF2YS91dGlsL01hcAEAA3B1dAEAOChMamF2YS9sYW5nL09iamVjdDtMamF2YS9sYW5nL09iamVjdDspTGphdmEvbGFuZy9PYmplY3Q7BwAdAQAwbmV0L21pbmVjcmFmdC9jbGllbnQvbW9kZWwvZ2VvbS9MYXllckRlZmluaXRpb25zAQAEQ29kZQEAD0xpbmVOdW1iZXJUYWJsZQEAC2NyZWF0ZVJvb3RzAQARKClMamF2YS91dGlsL01hcDsBAAlTaWduYXR1cmUBAF8oKUxqYXZhL3V0aWwvTWFwPExqYXZhL2xhbmcvT2JqZWN0O0xuZXQvbWluZWNyYWZ0L2NsaWVudC9tb2RlbC9nZW9tL2J1aWxkZXJzL0xheWVyRGVmaW5pdGlvbjs+OwEAClNvdXJjZUZpbGUBABVMYXllckRlZmluaXRpb25zLmphdmEAIQAcAAIAAAAAAAIAAQAFAAYAAQAeAAAAHQABAAEAAAAFKrcAAbEAAAABAB8AAAAGAAEAAAAFAAkAIAAhAAIAHgAAADcAAwABAAAAF7sAB1m3AAlLKrIACrgAELkAFgMAVyqwAAAAAQAfAAAADgADAAAABwAIAAgAFQAJACIAAAACACMAAQAkAAAAAgAl",
  "net/minecraft/client/model/geom/ModelLayers.class":
    "yv66vgAAAEUAEgoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWCQAIAAkHAAoMAAsADAEAK25ldC9taW5lY3JhZnQvY2xpZW50L21vZGVsL2dlb20vTW9kZWxMYXllcnMBAAVDSEVTVAEAEkxqYXZhL2xhbmcvT2JqZWN0OwEABENvZGUBAA9MaW5lTnVtYmVyVGFibGUBAAg8Y2xpbml0PgEAClNvdXJjZUZpbGUBABBNb2RlbExheWVycy5qYXZhACEACAACAAAAAQAZAAsADAAAAAIAAQAFAAYAAQANAAAAHQABAAEAAAAFKrcAAbEAAAABAA4AAAAGAAEAAAACAAgADwAGAAEADQAAACMAAgAAAAAAC7sAAlm3AAGzAAexAAAAAQAOAAAABgABAAAAAgABABAAAAACABE=",
  "net/minecraft/client/model/geom/builders/LayerDefinition.class":
    "yv66vgAAAEUADQoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQA4bmV0L21pbmVjcmFmdC9jbGllbnQvbW9kZWwvZ2VvbS9idWlsZGVycy9MYXllckRlZmluaXRpb24BAARDb2RlAQAPTGluZU51bWJlclRhYmxlAQAKU291cmNlRmlsZQEAFExheWVyRGVmaW5pdGlvbi5qYXZhACEABwACAAAAAAABAAEABQAGAAEACQAAAB0AAQABAAAABSq3AAGxAAAAAQAKAAAABgABAAAAAgABAAsAAAACAAw=",
  "net/minecraft/client/model/object/chest/ChestModel.class":
    "yv66vgAAAEUAEgoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQA4bmV0L21pbmVjcmFmdC9jbGllbnQvbW9kZWwvZ2VvbS9idWlsZGVycy9MYXllckRlZmluaXRpb24KAAcAAwcACwEAMm5ldC9taW5lY3JhZnQvY2xpZW50L21vZGVsL29iamVjdC9jaGVzdC9DaGVzdE1vZGVsAQAEQ29kZQEAD0xpbmVOdW1iZXJUYWJsZQEAD2NyZWF0ZUJvZHlMYXllcgEAPCgpTG5ldC9taW5lY3JhZnQvY2xpZW50L21vZGVsL2dlb20vYnVpbGRlcnMvTGF5ZXJEZWZpbml0aW9uOwEAClNvdXJjZUZpbGUBAA9DaGVzdE1vZGVsLmphdmEAIQAKAAIAAAAAAAIAAQAFAAYAAQAMAAAAHQABAAEAAAAFKrcAAbEAAAABAA0AAAAGAAEAAAADAAkADgAPAAEADAAAACAAAgAAAAAACLsAB1m3AAmwAAAAAQANAAAABgABAAAAAwABABAAAAACABE=",
  "net/minecraft/client/renderer/SpriteMapper.class":
    "yv66vgAAAEUAFQoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQAqbmV0L21pbmVjcmFmdC9jbGllbnQvcmVuZGVyZXIvU3ByaXRlTWFwcGVyCgAHAAMJAAcACwwADAANAQAVQkxPQ0tfRU5USVRJRVNfTUFQUEVSAQAsTG5ldC9taW5lY3JhZnQvY2xpZW50L3JlbmRlcmVyL1Nwcml0ZU1hcHBlcjsBAARDb2RlAQAPTGluZU51bWJlclRhYmxlAQAVZGVmYXVsdE5hbWVzcGFjZUFwcGx5AQAmKExqYXZhL2xhbmcvU3RyaW5nOylMamF2YS9sYW5nL09iamVjdDsBAAg8Y2xpbml0PgEAClNvdXJjZUZpbGUBABFTcHJpdGVNYXBwZXIuamF2YQAhAAcAAgAAAAEAGQAMAA0AAAADAAEABQAGAAEADgAAAB0AAQABAAAABSq3AAGxAAAAAQAPAAAABgABAAAAAgABABAAEQABAA4AAAAgAAIAAgAAAAi7AAJZtwABsAAAAAEADwAAAAYAAQAAAAQACAASAAYAAQAOAAAAIwACAAAAAAALuwAHWbcACbMACrEAAAABAA8AAAAGAAEAAAADAAEAEwAAAAIAFA==",
  "net/minecraft/client/renderer/blockentity/BlockEntityRenderers.class":
    "yv66vgAAAEUANAoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWCQAIAAkHAAoMAAsADAEAN25ldC9taW5lY3JhZnQvd29ybGQvbGV2ZWwvYmxvY2svZW50aXR5L0Jsb2NrRW50aXR5VHlwZXMBAAVDSEVTVAEAEkxqYXZhL2xhbmcvT2JqZWN0OxIAAAAODAAPABABAANnZXQBAB8oKUxqYXZhL3V0aWwvZnVuY3Rpb24vU3VwcGxpZXI7CgASABMHABQMABUAFgEAPm5ldC9taW5lY3JhZnQvY2xpZW50L3JlbmRlcmVyL2Jsb2NrZW50aXR5L0Jsb2NrRW50aXR5UmVuZGVyZXJzAQAIcmVnaXN0ZXIBADIoTGphdmEvbGFuZy9PYmplY3Q7TGphdmEvdXRpbC9mdW5jdGlvbi9TdXBwbGllcjspVgEABENvZGUBAA9MaW5lTnVtYmVyVGFibGUBAAlTaWduYXR1cmUBAG0oTGphdmEvbGFuZy9PYmplY3Q7TGphdmEvdXRpbC9mdW5jdGlvbi9TdXBwbGllcjxMbmV0L21pbmVjcmFmdC9jbGllbnQvcmVuZGVyZXIvYmxvY2tlbnRpdHkvQ2hlc3RSZW5kZXJlcjs+OylWAQAIPGNsaW5pdD4BAApTb3VyY2VGaWxlAQAZQmxvY2tFbnRpdHlSZW5kZXJlcnMuamF2YQEAEEJvb3RzdHJhcE1ldGhvZHMQACABABQoKUxqYXZhL2xhbmcvT2JqZWN0Ow8IACIKACMAAwcAJAEAN25ldC9taW5lY3JhZnQvY2xpZW50L3JlbmRlcmVyL2Jsb2NrZW50aXR5L0NoZXN0UmVuZGVyZXIQACYBADsoKUxuZXQvbWluZWNyYWZ0L2NsaWVudC9yZW5kZXJlci9ibG9ja2VudGl0eS9DaGVzdFJlbmRlcmVyOw8GACgKACkAKgcAKwwALAAtAQAiamF2YS9sYW5nL2ludm9rZS9MYW1iZGFNZXRhZmFjdG9yeQEAC21ldGFmYWN0b3J5AQDMKExqYXZhL2xhbmcvaW52b2tlL01ldGhvZEhhbmRsZXMkTG9va3VwO0xqYXZhL2xhbmcvU3RyaW5nO0xqYXZhL2xhbmcvaW52b2tlL01ldGhvZFR5cGU7TGphdmEvbGFuZy9pbnZva2UvTWV0aG9kVHlwZTtMamF2YS9sYW5nL2ludm9rZS9NZXRob2RIYW5kbGU7TGphdmEvbGFuZy9pbnZva2UvTWV0aG9kVHlwZTspTGphdmEvbGFuZy9pbnZva2UvQ2FsbFNpdGU7AQAMSW5uZXJDbGFzc2VzBwAwAQAlamF2YS9sYW5nL2ludm9rZS9NZXRob2RIYW5kbGVzJExvb2t1cAcAMgEAHmphdmEvbGFuZy9pbnZva2UvTWV0aG9kSGFuZGxlcwEABkxvb2t1cAAhABIAAgAAAAAAAwABAAUABgABABcAAAAdAAEAAQAAAAUqtwABsQAAAAEAGAAAAAYAAQAAAAQACAAVABYAAgAXAAAAGQAAAAIAAAABsQAAAAEAGAAAAAYAAQAAAAYAGQAAAAIAGgAIABsABgABABcAAAAkAAIAAAAAAAyyAAe6AA0AALgAEbEAAAABABgAAAAGAAEAAAAFAAMAHAAAAAIAHQAeAAAADAABACcAAwAfACEAJQAuAAAACgABAC8AMQAzABk=",
  "net/minecraft/client/renderer/blockentity/ChestRenderer.class":
    "yv66vgAAAEUAJwoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWCQAIAAkHAAoMAAsADAEAK25ldC9taW5lY3JhZnQvY2xpZW50L21vZGVsL2dlb20vTW9kZWxMYXllcnMBAAVDSEVTVAEAEkxqYXZhL2xhbmcvT2JqZWN0OwkADgAPBwAQDAARAAwBADduZXQvbWluZWNyYWZ0L2NsaWVudC9yZW5kZXJlci9ibG9ja2VudGl0eS9DaGVzdFJlbmRlcmVyAQAFbGF5ZXIJABMAFAcAFQwAFgAXAQAqbmV0L21pbmVjcmFmdC9jbGllbnQvcmVuZGVyZXIvU3ByaXRlTWFwcGVyAQAVQkxPQ0tfRU5USVRJRVNfTUFQUEVSAQAsTG5ldC9taW5lY3JhZnQvY2xpZW50L3JlbmRlcmVyL1Nwcml0ZU1hcHBlcjsIABkBAAxjaGVzdC9ub3JtYWwKABMAGwwAHAAdAQAVZGVmYXVsdE5hbWVzcGFjZUFwcGx5AQAmKExqYXZhL2xhbmcvU3RyaW5nOylMamF2YS9sYW5nL09iamVjdDsJAA4AHwwAIAAMAQAHVEVYVFVSRQEABChJKVYBAARDb2RlAQAPTGluZU51bWJlclRhYmxlAQAIPGNsaW5pdD4BAApTb3VyY2VGaWxlAQASQ2hlc3RSZW5kZXJlci5qYXZhACEADgACAAAAAgAYACAADAAAAAAAEQAMAAAAAwABAAUAIQABACIAAAAdAAEAAgAAAAUqtwABsQAAAAEAIwAAAAYAAQAAAAcAAQAFAAYAAQAiAAAAJAACAAEAAAAMKrcAASqyAAe1AA2xAAAAAQAjAAAABgABAAAACAAIACQABgABACIAAAAkAAIAAAAAAAyyABISGLYAGrMAHrEAAAABACMAAAAGAAEAAAAFAAEAJQAAAAIAJg==",
  "net/minecraft/world/level/block/Blocks.class":
    "yv66vgAAAEUAEgoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWCQAIAAkHAAoMAAsADAEAJm5ldC9taW5lY3JhZnQvd29ybGQvbGV2ZWwvYmxvY2svQmxvY2tzAQAFQ0hFU1QBABJMamF2YS9sYW5nL09iamVjdDsBAARDb2RlAQAPTGluZU51bWJlclRhYmxlAQAIPGNsaW5pdD4BAApTb3VyY2VGaWxlAQALQmxvY2tzLmphdmEAIQAIAAIAAAABABkACwAMAAAAAgABAAUABgABAA0AAAAdAAEAAQAAAAUqtwABsQAAAAEADgAAAAYAAQAAAAIACAAPAAYAAQANAAAAIwACAAAAAAALuwACWbcAAbMAB7EAAAABAA4AAAAGAAEAAAACAAEAEAAAAAIAEQ==",
  "net/minecraft/world/level/block/entity/BlockEntityTypes.class":
    "yv66vgAAAEUAGQoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWCQAIAAkHAAoMAAsADAEAJm5ldC9taW5lY3JhZnQvd29ybGQvbGV2ZWwvYmxvY2svQmxvY2tzAQAFQ0hFU1QBABJMamF2YS9sYW5nL09iamVjdDsKAA4ADwcAEAwAEQASAQA3bmV0L21pbmVjcmFmdC93b3JsZC9sZXZlbC9ibG9jay9lbnRpdHkvQmxvY2tFbnRpdHlUeXBlcwEACHJlZ2lzdGVyAQAnKFtMamF2YS9sYW5nL09iamVjdDspTGphdmEvbGFuZy9PYmplY3Q7CQAOAAkBAARDb2RlAQAPTGluZU51bWJlclRhYmxlAQAIPGNsaW5pdD4BAApTb3VyY2VGaWxlAQAVQmxvY2tFbnRpdHlUeXBlcy5qYXZhACEADgACAAAAAQAZAAsADAAAAAMAAQAFAAYAAQAUAAAAHQABAAEAAAAFKrcAAbEAAAABABUAAAAGAAEAAAADAIgAEQASAAEAFAAAACAAAgABAAAACLsAAlm3AAGwAAAAAQAVAAAABgABAAAABQAIABYABgABABQAAAApAAQAAAAAABEEvQACWQOyAAdTuAANswATsQAAAAEAFQAAAAYAAQAAAAQAAQAXAAAAAgAY",
};

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A ClassReader serving the synthetic stub classes (records which paths were requested). */
function fakeJar(requested: string[] = []): ClassReader {
  return {
    classBytes: async (path: string) => {
      requested.push(path);
      const b64 = FIXTURES[path];
      if (!b64) throw new Error("not in fake jar: " + path);
      return fromB64(b64);
    },
  };
}

describe("deriveBlockEntities — registry derived from bytecode", () => {
  it("maps block -> renderer -> geometry method with no hardcoded names", async () => {
    const derived = await deriveBlockEntities(fakeJar());
    // BlockEntityTypes.CHEST lists Blocks.CHEST; BlockEntityRenderers wires it to ChestRenderer.
    expect(derived.blockToRenderer.get("chest")).toBe("ChestRenderer");
    // ChestRenderer bakes ModelLayers.CHEST; LayerDefinitions maps that to ChestModel.createBodyLayer.
    expect(derived.rendererGeom.get("ChestRenderer")).toEqual([
      { cls: "model/object/chest/ChestModel", method: "createBodyLayer" },
    ]);
  });

  it("resolves the Renderer::new invokedynamic via the BootstrapMethods table", async () => {
    // ChestRenderer is reachable only by following the lambda's impl MethodHandle (2nd bootstrap arg).
    const derived = await deriveBlockEntities(fakeJar());
    expect([...derived.blockToRenderer.values()]).toContain("ChestRenderer");
  });

  it("derives the renderer's block-entity texture from SpriteMapper.defaultNamespaceApply", async () => {
    // static init: BLOCK_ENTITIES_MAPPER.defaultNamespaceApply("chest/normal") → "entity/chest/normal".
    const derived = await deriveBlockEntities(fakeJar());
    expect(derived.rendererTexture.get("ChestRenderer")).toEqual(["entity/chest/normal"]);
  });

  it("reads the registries from their canonical jar paths and caches per reader", async () => {
    const requested: string[] = [];
    const jar = fakeJar(requested);
    await deriveBlockEntities(jar);
    await deriveBlockEntities(jar); // cached → no further reads
    expect(requested).toContain("net/minecraft/client/renderer/blockentity/BlockEntityRenderers.class");
    expect(requested).toContain("net/minecraft/world/level/block/entity/BlockEntityTypes.class");
    expect(requested).toContain("net/minecraft/client/model/geom/LayerDefinitions.class");
    // Second call served from cache: each class fetched exactly once.
    expect(new Set(requested).size).toBe(requested.length);
  });
});
