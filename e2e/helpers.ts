// e2e/helpers.ts
import { test } from "@playwright/test";

type Page = Parameters<Parameters<typeof test>[1]>[0]["page"];

/**
 * Helper: draw the WebGL canvas into a 2D offscreen canvas and count
 * distinct pixel colours.  Returns { nonBackground: number, distinct: number }
 * where nonBackground = pixels that are not fully-transparent (alpha > 0) and
 * distinct = number of unique RGBA values seen (capped at 256 for speed).
 *
 * We rely on preserveDrawingBuffer: true being set on the WebGLRenderer so
 * that the pixel data is still valid after the rAF has completed.
 */
export async function countCanvasPixels(
  page: Page,
  testId: string,
): Promise<{ nonBackground: number; distinct: number }> {
  return page.evaluate((tid) => {
    const host = document.querySelector(`[data-testid="${tid}"]`);
    if (!host) return { nonBackground: 0, distinct: 0 };
    const canvas = host.querySelector("canvas") as HTMLCanvasElement | null;
    if (!canvas) return { nonBackground: 0, distinct: 0 };

    // Copy from the WebGL canvas into a 2-D canvas so we can read pixels.
    const c2 = document.createElement("canvas");
    c2.width = canvas.width;
    c2.height = canvas.height;
    const ctx = c2.getContext("2d");
    if (!ctx) return { nonBackground: 0, distinct: 0 };
    ctx.drawImage(canvas, 0, 0);

    const data = ctx.getImageData(0, 0, c2.width, c2.height).data;
    let nonBackground = 0;
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a > 0) nonBackground++;
      // Pack 4 bytes into a single integer for the Set (cap at 256 distinct).
      if (seen.size < 256) {
        seen.add(((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | a) >>> 0);
      }
    }
    return { nonBackground, distinct: seen.size };
  }, testId);
}

/**
 * Helper: attach a console error collector to the page.
 * Returns the mutable array that accumulates error messages as the test runs.
 * Call this before navigating to ensure no errors are missed.
 */
export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}
