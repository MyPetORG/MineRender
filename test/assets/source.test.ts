import { describe, it, expect } from "vitest";
import { McAssetCloudSource, normalizeName } from "../../src/assets/source";

describe("McAssetCloudSource", () => {
  it("defaults to version 1.20", () => {
    expect(new McAssetCloudSource().root).toBe("https://assets.mcasset.cloud/1.20");
  });
  it("resolves a path against the root without double slashes", () => {
    const s = new McAssetCloudSource("1.19");
    expect(s.resolve("/assets/minecraft/models/block/stone.json"))
      .toBe("https://assets.mcasset.cloud/1.19/assets/minecraft/models/block/stone.json");
  });
});

describe("normalizeName", () => {
  it("strips the minecraft namespace", () => {
    expect(normalizeName("minecraft:block/stone")).toBe("block/stone");
    expect(normalizeName("block/stone")).toBe("block/stone");
  });
});
