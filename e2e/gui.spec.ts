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

test("onSlotClick fires with slot 0 when canvas slot-0 center is clicked", async ({ page }) => {
  const errors = collectConsoleErrors(page);

  await page.goto("/?hermetic=1#gui");
  const example = page.getByTestId("example-gui");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow time for GUI texture load + WebGL frames
  await page.waitForTimeout(1500);
  expect(errors, errors.join("\n")).toHaveLength(0);

  // Locate the canvas and click at the pixel coordinates for slot-0 center.
  // body is 176 x (18 + 6*18 = 126). The canvas size is set by the renderer to
  // match the container element (400px tall). The slot-0 center in GUI px = (17, 27).
  // We use clientToGuiPixel in reverse: find canvas bounding rect, then compute
  // the viewport click position.
  const canvas = example.locator("canvas");
  const bbox = await canvas.boundingBox();
  if (!bbox) throw new Error("canvas not found");

  // GUI body: width=176, height=126. scale = min(bbox.width/176, bbox.height/126).
  const scale = Math.min(bbox.width / 176, bbox.height / 126);
  const drawnW = 176 * scale;
  const drawnH = 126 * scale;
  const offsetX = (bbox.width - drawnW) / 2;
  const offsetY = (bbox.height - drawnH) / 2;

  // slot 0 center in GUI px: x=8+9=17, y=18+9=27
  const clickX = bbox.x + offsetX + 17 * scale;
  const clickY = bbox.y + offsetY + 27 * scale;

  await page.mouse.click(clickX, clickY);
  const slotIndicator = page.getByTestId("gui-last-slot");
  await expect(slotIndicator).toHaveText("0");
});

test("gui slot affordances render: highlight on slot 10 + region band", async ({ page }) => {
  const errors = collectConsoleErrors(page);

  await page.goto("/?hermetic=1#gui");
  const example = page.getByTestId("example-gui");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow time for GUI texture load + WebGL frames + affordance rendering
  await page.waitForTimeout(1500);
  expect(errors, errors.join("\n")).toHaveLength(0);

  await expect(example).toHaveScreenshot("affordances.png", { maxDiffPixelRatio: 0.05 });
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
