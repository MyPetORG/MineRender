// e2e/global-bundle.spec.ts
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("IIFE bundle exposes window.MineRender with renderer classes", async ({ page }) => {
  const bundle = readFileSync(resolve("dist/minerender.global.js"), "utf8");
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle });
  const names = await page.evaluate(() =>
    Object.keys((window as unknown as { MineRender: Record<string, unknown> }).MineRender),
  );
  for (const n of [
    "VERSION",
    "SkinRender",
    "ModelRender",
    "EntityRender",
    "GuiRender",
    "CombinedRender",
    "Render",
    "McAssetCloudSource",
    "parseNbt",
    "structureToModels",
    "schematicToModels",
  ]) {
    expect(names).toContain(n);
  }
});
