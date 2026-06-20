import { EntityRender } from "minerender/entity"; // alias -> ../src in dev
import type { AssetSource } from "minerender";

// localSource serves the bundled demo assets from the site origin so the showcase/e2e
// work offline; real usage relies on the default McAssetCloudSource (as shown in the snippet below).
const localSource: AssetSource = {
  root: "",
  resolve(p: string): string {
    return p.startsWith("/") ? p : `/${p}`;
  },
};

export const entitySnippet = `import { EntityRender } from "minerender/entity";
const r = new EntityRender({}, document.querySelector("#canvas"));
await r.render({ model: "creeper", texture: "creeper/creeper" });`;

export async function mountEntity(container: HTMLElement): Promise<void> {
  container.dataset.testid = "example-entity";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = entitySnippet;
  container.append(canvas, code);
  const r = new EntityRender({ source: localSource, showOutlines: false }, canvas);
  await r.render({ model: "creeper", texture: "creeper/creeper" });
}
