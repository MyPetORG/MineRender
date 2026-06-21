// e2e/model.spec.ts
import { test, expect } from "@playwright/test";

test("model example renders without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto("/?hermetic=1#model");
  const example = page.getByTestId("example-model");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow time for worker model parse + texture load + WebGL frames
  await page.waitForTimeout(1500);
  expect(errors, errors.join("\n")).toHaveLength(0);
  await expect(example).toHaveScreenshot("model-example.png", { maxDiffPixelRatio: 0.05 });
});

test("structure example renders without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto("/?hermetic=1#structure");
  const example = page.getByTestId("example-structure");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow time for NBT parse + worker model resolve + texture load + WebGL frames
  await page.waitForTimeout(1500);
  expect(errors, errors.join("\n")).toHaveLength(0);
  await expect(example).toHaveScreenshot("structure-example.png", { maxDiffPixelRatio: 0.05 });
});
