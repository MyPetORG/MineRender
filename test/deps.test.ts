import { describe, it, expect } from "vitest";

describe("nbt deps", () => {
  it("can import prismarine-nbt and pako", async () => {
    const nbt = await import("prismarine-nbt");
    const pako = await import("pako");
    expect(typeof nbt.parse).toBe("function");
    expect(typeof pako.ungzip).toBe("function");
  });
});
