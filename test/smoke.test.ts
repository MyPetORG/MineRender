import { describe, it, expect } from "vitest";
import { VERSION } from "../src/index";

describe("toolchain", () => {
  it("exposes a version string", () => {
    expect(typeof VERSION).toBe("string");
  });
});
