import { EntityRender } from "minerender/entity"; // alias -> ../src in dev
import type { AssetSource } from "minerender";

// The entity MODEL JSON uses MineRender's own /res/models/entities/<name>.json format,
// which is NOT published on the public CDN — so the model always loads from localSource.
// The TEXTURE, however, is a standard MC asset that IS on the CDN, so by default we load
// the real creeper texture from there (modelSource=local, source=CDN). ?hermetic=1 forces
// the texture local too (solid-green fixture) for offline/e2e runs.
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
  // Default → real creeper texture from the CDN; ?hermetic=1 → local green fixture (offline/e2e).
  const hermetic = new URLSearchParams(location.search).has("hermetic");
  container.dataset.testid = "example-entity";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = entitySnippet;
  container.append(canvas, code);
  const r = new EntityRender(
    {
      modelSource: localSource,
      ...(hermetic ? { source: localSource } : {}),
      showOutlines: false,
      controls: { autoRotate: !hermetic },
      // Frame the full creeper (model spans y≈0..26); centre on its mid-height.
      camera: { x: 34, y: 22, z: 42, target: [0, 12, 0] },
    },
    canvas,
  );
  await r.render({ model: "creeper", texture: "creeper/creeper" });
}
