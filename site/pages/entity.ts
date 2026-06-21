import { EntityRender } from "minerender/entity"; // alias -> ../src in dev
import type { AssetSource } from "minerender";

// Entity always uses localSource regardless of ?hermetic=1.
// The entity model JSON uses MineRender's own /res/models/entities/<name>.json format,
// which is NOT published on the public CDN (assets.mcasset.cloud). The CDN only carries
// the raw Minecraft data packs; MineRender's entity descriptors are project-local.
// As a result there is no CDN fallback for entity — localSource is always correct here.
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
  const r = new EntityRender(
    { source: localSource, showOutlines: false, controls: { autoRotate: true } },
    canvas,
  );
  await r.render({ model: "creeper", texture: "creeper/creeper" });
}
