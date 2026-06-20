import { SkinRender } from "minerender/skin"; // alias -> ../src in dev

export const skinSnippet = `import { SkinRender } from "minerender/skin";
const r = new SkinRender({ slim: false }, document.querySelector("#canvas"));
await r.render("/skins/steve.png");`;

export async function mountSkin(container: HTMLElement): Promise<void> {
  container.dataset.testid = "example-skin";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = skinSnippet;
  container.append(canvas, code);
  const r = new SkinRender({ slim: false }, canvas);
  await r.render("/skins/steve.png");
}
