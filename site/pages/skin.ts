import { SkinRender } from "minerender/skin"; // alias -> ../src in dev
import { MC_VERSION } from "minerender";

// CDN skin URL for the live showcase (default wide Steve).
// Adjust the version/path if it 404s on the CDN.
// SkinRender takes a direct texture URL — there is no `source` option for skins.
const STEVE_CDN = `https://assets.mcasset.cloud/${MC_VERSION}/assets/minecraft/textures/entity/player/wide/steve.png`;

export const skinSnippet = `import { SkinRender } from "minerender/skin";
const r = new SkinRender({ slim: false }, document.querySelector("#canvas"));
await r.render("${STEVE_CDN}");`;

export async function mountSkin(container: HTMLElement): Promise<void> {
  // ?hermetic=1 → use local placeholder fixture (offline/e2e safe).
  // Default → fetch the real Steve skin from the public CDN.
  const hermetic = new URLSearchParams(location.search).has("hermetic");
  const skinSrc = hermetic ? "/skins/steve.png" : STEVE_CDN;

  container.dataset.testid = "example-skin";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = skinSnippet;
  container.append(canvas, code);
  // autoRotate off in hermetic mode so e2e screenshots stay deterministic.
  const r = new SkinRender({ slim: false, controls: { autoRotate: !hermetic } }, canvas);
  await r.render(skinSrc);
}
