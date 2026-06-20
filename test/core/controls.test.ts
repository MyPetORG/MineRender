import { describe, it, expect } from "vitest";
import { applyControlsOptions } from "../../src/core/controls";

describe("applyControlsOptions", () => {
  it("maps ControlsOptions onto the controls-like object", () => {
    const stub = { enabled: false, enableZoom: true, enableRotate: false, enablePan: true };
    applyControlsOptions(stub, { enabled: true, zoom: false, rotate: true, pan: false });
    expect(stub.enabled).toBe(true);
    expect(stub.enableZoom).toBe(false);
    expect(stub.enableRotate).toBe(true);
    expect(stub.enablePan).toBe(false);
  });

  it("disables all controls when all options are false", () => {
    const stub = { enabled: true, enableZoom: true, enableRotate: true, enablePan: true };
    applyControlsOptions(stub, { enabled: false, zoom: false, rotate: false, pan: false });
    expect(stub.enabled).toBe(false);
    expect(stub.enableZoom).toBe(false);
    expect(stub.enableRotate).toBe(false);
    expect(stub.enablePan).toBe(false);
  });

  it("enables all controls when all options are true", () => {
    const stub = { enabled: false, enableZoom: false, enableRotate: false, enablePan: false };
    applyControlsOptions(stub, { enabled: true, zoom: true, rotate: true, pan: true });
    expect(stub.enabled).toBe(true);
    expect(stub.enableZoom).toBe(true);
    expect(stub.enableRotate).toBe(true);
    expect(stub.enablePan).toBe(true);
  });
});
