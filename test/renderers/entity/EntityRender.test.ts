// test/renderers/entity/EntityRender.test.ts
import { describe, it, expect } from "vitest";
import { EntityRender, type EntityRenderOptions } from "../../../src/renderers/entity";
import type { RenderType } from "../../../src/core/types";

class ProbeEntity extends EntityRender {
  get type(): RenderType {
    return (this as unknown as { renderType: RenderType }).renderType;
  }
}

describe("EntityRender", () => {
  it("declares the entity renderType and merges entity camera defaults", () => {
    const opts: EntityRenderOptions = { camera: { x: 99 } as never };
    const r = new ProbeEntity(opts);
    expect(r.type).toBe("entity");
    // entity default camera target is [0, 16, 0]; user override of x applies.
    expect(r.options.camera.x).toBe(99);
    expect(r.options.camera.target).toEqual([0, 16, 0]);
  });
});
