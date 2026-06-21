import { SkinRender } from "minerender/skin";
import { ModelRender } from "minerender/model";
import { CombinedRender } from "minerender/combined";
import type { AssetSource } from "minerender";

// localSource serves the bundled demo assets from the site origin so the showcase/e2e work offline;
// real usage relies on the default McAssetCloudSource (as shown in the snippet above).
const localSource: AssetSource = {
  root: "",
  resolve(p: string): string {
    return p.startsWith("/") ? p : `/${p}`;
  },
};

export const combinedSnippet = `import { SkinRender } from "minerender/skin";
import { ModelRender } from "minerender/model";
import { CombinedRender } from "minerender/combined";

const canvas = document.querySelector("#canvas");
const combined = new CombinedRender({}, canvas);
const skin = new SkinRender({}, canvas);
const model = new ModelRender({}, canvas);
// init() must run before children's render() so the shared scene/camera is ready
combined.init([skin, model]);
await skin.render("/skins/steve.png");
await model.render(["block/stone"]);
combined.render();`;

export async function mountCombined(container: HTMLElement): Promise<void> {
  container.dataset.testid = "example-combined";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = combinedSnippet;
  container.append(canvas, code);

  const combined = new CombinedRender({}, canvas);
  const skin = new SkinRender({}, canvas);
  const model = new ModelRender({ source: localSource }, canvas);

  // init() attaches children to the shared scene/camera/renderer BEFORE their render() calls.
  // Children check this.attached to skip initScene() and start() — the combined loop drives all.
  combined.init([skin, model]);
  await skin.render("/skins/steve.png");
  // Offset the block to the right so skin and block are visibly separate in the combined scene.
  // Skin body centre is at x=0; offsetting by +20 units moves the block to the right in model space.
  await model.render([{ model: "block/stone", offset: [20, -10, 0] }]);
  combined.render();
}
