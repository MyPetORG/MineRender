import { describe, it, expect } from "vitest";
import { applyControlsOptions } from "../../src/core/controls";

describe("applyControlsOptions", () => {
  it("maps ControlsOptions onto the controls-like object", () => {
    const stub = {
      enabled: false,
      enableZoom: true,
      enableRotate: false,
      enablePan: true,
      autoRotate: false,
      autoRotateSpeed: 0,
    };
    applyControlsOptions(stub, {
      enabled: true,
      zoom: false,
      rotate: true,
      pan: false,
      autoRotate: true,
      autoRotateSpeed: 3,
    });
    expect(stub.enabled).toBe(true);
    expect(stub.enableZoom).toBe(false);
    expect(stub.enableRotate).toBe(true);
    expect(stub.enablePan).toBe(false);
    expect(stub.autoRotate).toBe(true);
    expect(stub.autoRotateSpeed).toBe(3);
  });

  it("disables all controls (incl. autoRotate) when all options are false", () => {
    const stub = {
      enabled: true,
      enableZoom: true,
      enableRotate: true,
      enablePan: true,
      autoRotate: true,
      autoRotateSpeed: 2,
    };
    applyControlsOptions(stub, {
      enabled: false,
      zoom: false,
      rotate: false,
      pan: false,
      autoRotate: false,
      autoRotateSpeed: 0,
    });
    expect(stub.enabled).toBe(false);
    expect(stub.enableZoom).toBe(false);
    expect(stub.enableRotate).toBe(false);
    expect(stub.enablePan).toBe(false);
    expect(stub.autoRotate).toBe(false);
  });

  it("enables all controls when all options are true", () => {
    const stub = {
      enabled: false,
      enableZoom: false,
      enableRotate: false,
      enablePan: false,
      autoRotate: false,
      autoRotateSpeed: 0,
    };
    applyControlsOptions(stub, {
      enabled: true,
      zoom: true,
      rotate: true,
      pan: true,
      autoRotate: true,
      autoRotateSpeed: 2,
    });
    expect(stub.enabled).toBe(true);
    expect(stub.enableZoom).toBe(true);
    expect(stub.enableRotate).toBe(true);
    expect(stub.enablePan).toBe(true);
    expect(stub.autoRotate).toBe(true);
    expect(stub.autoRotateSpeed).toBe(2);
  });
});
