// src/renderers/model/animation.ts
// Frame sequencer for animated block textures (.mcmeta). Kept separate from the renderer so the
// timing logic is unit-testable.

export interface AnimationFrame {
  /** Frame index into the vertical texture strip. */
  index: number;
  /** Frame duration in Minecraft ticks (1 tick = 50ms). */
  time: number;
}

/**
 * Steps through an animated-texture frame sequence. `advance(deltaMs)` returns the new frame index
 * when a frame boundary is crossed, otherwise null.
 *
 * The per-call delta is clamped to the current frame's duration, so a long gap — when the render
 * loop was paused because the canvas scrolled off-screen or the tab was hidden (pauseHidden) —
 * advances at most one frame on resume instead of fast-forwarding through dozens of frames to
 * "catch up" to wall-clock time. Normal per-frame deltas (≈16ms) are well under a frame's duration,
 * so steady-state playback is unaffected.
 */
export function makeFrameSequencer(seq: AnimationFrame[]) {
  let pos = 0;
  let elapsed = 0;
  return {
    /** The current frame index. */
    index(): number {
      return seq[pos]!.index;
    },
    /** Advance by `deltaMs`; returns the new frame index if it changed, else null. */
    advance(deltaMs: number): number | null {
      const frameMs = seq[pos]!.time * 50;
      elapsed += Math.min(deltaMs, frameMs);
      if (elapsed < frameMs) return null;
      elapsed -= frameMs;
      pos = (pos + 1) % seq.length;
      return seq[pos]!.index;
    },
  };
}
