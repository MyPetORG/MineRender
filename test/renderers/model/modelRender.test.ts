// test/renderers/model/modelRender.test.ts
import { describe, it, expect } from "vitest";
import { ModelRender, normalizeInput } from "../../../src/renderers/model/ModelRender";

describe("normalizeInput", () => {
  it("wraps a bare string and parses block/ prefix", () => {
    expect(normalizeInput("block/stone")).toEqual({ model: "stone", type: "block" });
    expect(normalizeInput("item/diamond")).toEqual({ model: "diamond", type: "item" });
  });
  it("passes object inputs through, defaulting type to block", () => {
    expect(normalizeInput({ model: "stone" })).toEqual({ model: "stone", type: "block" });
    expect(normalizeInput({ model: "stone", offset: [16, 0, 0] }).offset).toEqual([16, 0, 0]);
  });
});

describe("ModelRender options", () => {
  it("defaults useWorker on and merges model camera defaults", () => {
    const r = new ModelRender();
    expect(r.options.camera.type).toBe("perspective");
    expect(r.useWorker).toBe(true);
  });
  it("allows disabling the worker", () => {
    const r = new ModelRender({ useWorker: false });
    expect(r.useWorker).toBe(false);
  });
});
