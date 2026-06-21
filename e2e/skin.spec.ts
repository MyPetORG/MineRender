// e2e/skin.spec.ts
import { test, expect } from "@playwright/test";

test("skin example renders without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto("/?hermetic=1#skin");
  const example = page.getByTestId("example-skin");
  await expect(example.locator("canvas")).toBeVisible();
  // Allow several frames for Three.js/WebGL to render.
  await page.waitForTimeout(1000);
  expect(errors, errors.join("\n")).toHaveLength(0);
  await expect(example).toHaveScreenshot("skin-example.png", { maxDiffPixelRatio: 0.05 });
});
