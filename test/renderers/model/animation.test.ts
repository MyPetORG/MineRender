// test/renderers/model/animation.test.ts
import { describe, it, expect } from "vitest";
import { makeFrameSequencer } from "../../../src/renderers/model/animation";

describe("makeFrameSequencer", () => {
  it("advances on frame-duration boundaries and returns null in between", () => {
    const s = makeFrameSequencer([
      { index: 0, time: 1 }, // 1 tick = 50ms
      { index: 1, time: 1 },
    ]);
    expect(s.index()).toBe(0);
    expect(s.advance(30)).toBeNull(); // 30ms < 50ms — no step yet
    expect(s.advance(30)).toBe(1); // 60ms ≥ 50ms — step to frame 1
    expect(s.advance(50)).toBe(0); // wraps back to frame 0
  });

  it("clamps a long pause gap to a single frame (no fast-forward catch-up)", () => {
    const s = makeFrameSequencer([
      { index: 0, time: 1 },
      { index: 1, time: 1 },
      { index: 2, time: 1 },
      { index: 3, time: 1 },
    ]);
    // The render loop was paused (off-screen) for 10s. On resume the delta is huge, but the
    // sequencer must advance only ONE frame — not 200 — so it doesn't visibly fast-forward.
    expect(s.advance(10_000)).toBe(1);
    expect(s.advance(10_000)).toBe(2); // each subsequent resume advances exactly one more
    expect(s.advance(10_000)).toBe(3);
  });

  it("honours per-frame durations", () => {
    const s = makeFrameSequencer([
      { index: 0, time: 2 }, // 100ms
      { index: 1, time: 1 }, // 50ms
    ]);
    expect(s.advance(90)).toBeNull(); // 90ms < 100ms
    expect(s.advance(20)).toBe(1); // 110ms ≥ 100ms — step
    expect(s.advance(50)).toBe(0); // frame 1 is 50ms — steps immediately
  });
});
