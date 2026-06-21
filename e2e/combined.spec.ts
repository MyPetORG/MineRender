// e2e/combined.spec.ts
import { test, expect } from "@playwright/test";
import { countCanvasPixels, collectConsoleErrors } from "./helpers.js";

test("combined example renders without errors", async ({ page }) => {
  const errors = collectConsoleErrors(page);

  await page.goto("/?hermetic=1#combined");
  const example = page.getByTestId("example-combined");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow time for skin + block model load, worker resolve, texture fetch, and WebGL frames
  await page.waitForTimeout(2000);
  expect(errors, errors.join("\n")).toHaveLength(0);

  // POSITIVE CONTENT ASSERTION: canvas must contain non-blank, non-uniform pixels.
  // Both the skin and the offset block must produce visible content.
  const { nonBackground, distinct } = await countCanvasPixels(page, "example-combined");
  expect(
    nonBackground,
    `Combined canvas has no non-transparent pixels (nonBackground=${nonBackground}). The render appears blank.`,
  ).toBeGreaterThan(100);
  expect(
    distinct,
    `Combined canvas has only ${distinct} distinct colour(s) — render appears uniform/invisible.`,
  ).toBeGreaterThan(2);

  await expect(example).toHaveScreenshot("combined-example.png", { maxDiffPixelRatio: 0.05 });
});
