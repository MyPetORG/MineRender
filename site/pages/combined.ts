import { SkinRender } from "minerender/skin";
import { ModelRender } from "minerender/model";
import { CombinedRender } from "minerender/combined";
import type { AssetSource } from "minerender";
import { MC_VERSION } from "minerender";

/**
 * A hermetic AssetSource that resolves all paths against the current dev server
 * origin (root = ""), so fixtures under site/public/assets/ are used instead
 * of the live CDN at assets.mcasset.cloud.
 * Used only when ?hermetic=1 is present (offline/e2e mode).
 */
const localSource: AssetSource = {
  root: "",
  resolve(p: string): string {
    return p.startsWith("/") ? p : `/${p}`;
  },
};

// CDN skin URL for the live showcase (default wide Steve).
// Adjust the version/path if it 404s on the CDN.
// SkinRender takes a direct texture URL — there is no `source` option for skins.
const STEVE_CDN = `https://assets.mcasset.cloud/${MC_VERSION}/assets/minecraft/textures/entity/player/wide/steve.png`;

export const combinedSnippet = `import { SkinRender } from "minerender/skin";
import { ModelRender } from "minerender/model";
import { CombinedRender } from "minerender/combined";

const canvas = document.querySelector("#canvas");
const combined = new CombinedRender({}, canvas);
const skin = new SkinRender({}, canvas);
const model = new ModelRender({}, canvas);
// init() must run before children's render() so the shared scene/camera is ready
combined.init([skin, model]);
await skin.render("${STEVE_CDN}");
await model.render(["block/stone"]);
combined.render();`;

export async function mountCombined(container: HTMLElement): Promise<void> {
  // ?hermetic=1 → use local fixtures (offline/e2e); default → real CDN assets.
  const hermetic = new URLSearchParams(location.search).has("hermetic");
  const skinSrc = hermetic ? "/skins/steve.png" : STEVE_CDN;

  container.dataset.testid = "example-combined";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = combinedSnippet;
  container.append(canvas, code);

  const combined = new CombinedRender({ controls: { autoRotate: !hermetic } }, canvas);
  const skin = new SkinRender({}, canvas);
  const model = new ModelRender(hermetic ? { source: localSource } : {}, canvas);

  // init() attaches children to the shared scene/camera/renderer BEFORE their render() calls.
  // Children check this.attached to skip initScene() and start() — the combined loop drives all.
  combined.init([skin, model]);
  await skin.render(skinSrc);
  // Offset the block to the right so skin and block are visibly separate in the combined scene.
  // Skin body centre is at x=0; offsetting by +20 units moves the block to the right in model space.
  await model.render([{ model: "block/stone", offset: [20, -10, 0] }]);
  combined.render();
}
