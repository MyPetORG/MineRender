// test/workers/client.test.ts
import { describe, it, expect } from "vitest";
import { InlineModelClient, createModelClient } from "../../src/workers/client";
import type { ModelJson } from "../../src/formats/model";

const models: Record<string, ModelJson> = {
  "block/cube": {
    elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { up: { texture: "#all" } } }],
    textures: { all: "block/stone" },
  },
};

describe("InlineModelClient", () => {
  it("dispatches in-process and assigns ids", async () => {
    const client = new InlineModelClient();
    const res = await client.send({ kind: "resolveModel", name: "block/cube", models });
    expect(res.ok).toBe(true);
    expect(typeof res.id).toBe("number");
    client.dispose();
  });
});

describe("createModelClient", () => {
  it("falls back to inline when Worker is unavailable", () => {
    const client = createModelClient(true);
    expect(client).toBeInstanceOf(InlineModelClient);
  });
  it("uses inline when useWorker is false", () => {
    expect(createModelClient(false)).toBeInstanceOf(InlineModelClient);
  });
});
