import { describe, it, expect } from "vitest";

describe("nbt deps", () => {
  it("can import nbtify with a read() function", async () => {
    const nbtify = await import("nbtify");
    expect(typeof nbtify.read).toBe("function");
  });
});
