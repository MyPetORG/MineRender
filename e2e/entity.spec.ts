// e2e/entity.spec.ts
import { test, expect } from "@playwright/test";

/**
 * Helper: draw the WebGL canvas into a 2D offscreen canvas and count
 * distinct pixel colours.  Returns { nonBackground: number, distinct: number }
 * where nonBackground = pixels that are not fully-transparent (alpha > 0) and
 * distinct = number of unique RGBA values seen (capped at 256 for speed).
 *
 * We rely on preserveDrawingBuffer: true being set on the WebGLRenderer so
 * that the pixel data is still valid after the rAF has completed.
 */
async function countCanvasPixels(
  page: Parameters<Parameters<typeof test>[1]>[0]["page"],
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

// ── helpers ──────────────────────────────────────────────────────────────────

function collectErrors(page: Parameters<Parameters<typeof test>[1]>[0]["page"]): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

// ── tests ─────────────────────────────────────────────────────────────────────

test("entity example renders without errors", async ({ page }) => {
  const errors = collectErrors(page);

  await page.goto("/#entity");
  const example = page.getByTestId("example-entity");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow time for entity model load + texture fetch + WebGL frames
  await page.waitForTimeout(1500);
  expect(errors, errors.join("\n")).toHaveLength(0);

  // POSITIVE CONTENT ASSERTION: canvas must contain non-blank, non-uniform pixels.
  const { nonBackground, distinct } = await countCanvasPixels(page, "example-entity");
  expect(
    nonBackground,
    `Entity canvas has no non-transparent pixels (nonBackground=${nonBackground}). The render appears blank.`,
  ).toBeGreaterThan(100);
  expect(
    distinct,
    `Entity canvas has only ${distinct} distinct colour(s) — render appears uniform/invisible.`,
  ).toBeGreaterThan(2);

  await expect(example).toHaveScreenshot("entity-example.png", { maxDiffPixelRatio: 0.05 });
});

test("entity re-render: navigate away then back still renders correctly", async ({ page }) => {
  const errors = collectErrors(page);

  // First visit
  await page.goto("/#entity");
  await expect(page.getByTestId("example-entity").locator("canvas")).toBeVisible();
  await page.waitForTimeout(1500);

  // Navigate away to GUI
  await page.goto("/#gui");
  await expect(page.getByTestId("example-gui").locator("canvas")).toBeVisible();
  await page.waitForTimeout(500);

  // Navigate back to entity
  await page.goto("/#entity");
  const example = page.getByTestId("example-entity");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow re-render to settle
  await page.waitForTimeout(1500);

  expect(errors, errors.join("\n")).toHaveLength(0);

  // Canvas must still be non-blank after re-navigation
  const { nonBackground, distinct } = await countCanvasPixels(page, "example-entity");
  expect(
    nonBackground,
    `Entity canvas blank after re-navigation (nonBackground=${nonBackground}).`,
  ).toBeGreaterThan(100);
  expect(
    distinct,
    `Entity canvas uniform after re-navigation (distinct=${distinct}).`,
  ).toBeGreaterThan(2);

  await expect(example).toHaveScreenshot("entity-example-rerender.png", { maxDiffPixelRatio: 0.05 });
});
