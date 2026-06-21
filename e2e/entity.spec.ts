// e2e/entity.spec.ts
import { test, expect } from "@playwright/test";
import { countCanvasPixels, collectConsoleErrors } from "./helpers.js";

// ── tests ─────────────────────────────────────────────────────────────────────

test("entity example renders without errors", async ({ page }) => {
  const errors = collectConsoleErrors(page);

  await page.goto("/?hermetic=1#entity");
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
  const errors = collectConsoleErrors(page);

  // First visit
  await page.goto("/?hermetic=1#entity");
  await expect(page.getByTestId("example-entity").locator("canvas")).toBeVisible();
  await page.waitForTimeout(1500);

  // Navigate away to GUI
  await page.goto("/?hermetic=1#gui");
  await expect(page.getByTestId("example-gui").locator("canvas")).toBeVisible();
  await page.waitForTimeout(500);

  // Navigate back to entity
  await page.goto("/?hermetic=1#entity");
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

  await expect(example).toHaveScreenshot("entity-example-rerender.png", {
    maxDiffPixelRatio: 0.05,
  });
});
