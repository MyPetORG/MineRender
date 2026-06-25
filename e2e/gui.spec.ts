// e2e/gui.spec.ts
import { test, expect } from "@playwright/test";
import { countCanvasPixels, collectConsoleErrors } from "./helpers.js";

test("gui example renders without errors", async ({ page }) => {
  const errors = collectConsoleErrors(page);

  await page.goto("/?hermetic=1#gui");
  const example = page.getByTestId("example-gui");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow time for GUI texture load + WebGL frames
  await page.waitForTimeout(1500);
  expect(errors, errors.join("\n")).toHaveLength(0);

  // POSITIVE CONTENT ASSERTION: canvas must contain non-blank, non-uniform pixels.
  const { nonBackground, distinct } = await countCanvasPixels(page, "example-gui");
  expect(
    nonBackground,
    `GUI canvas has no non-transparent pixels (nonBackground=${nonBackground}). The render appears blank.`,
  ).toBeGreaterThan(100);
  expect(
    distinct,
    `GUI canvas has only ${distinct} distinct colour(s) — render appears uniform/invisible.`,
  ).toBeGreaterThan(2);

  await expect(example).toHaveScreenshot("gui-example.png", { maxDiffPixelRatio: 0.05 });
});

test("gui block icon renders non-blank", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/?hermetic=1#gui");
  const example = page.getByTestId("example-gui-block");
  await expect(example.locator("canvas")).toBeVisible();
  await page.waitForTimeout(2000);
  expect(errors, errors.join("\n")).toHaveLength(0);
  const { nonBackground, distinct } = await countCanvasPixels(page, "example-gui-block");
  expect(nonBackground).toBeGreaterThan(100);
  expect(distinct).toBeGreaterThan(2);
});
