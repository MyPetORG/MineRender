import { ModelRender } from "minerender/model"; // alias -> ../src in dev
import { parseNbt, structureToModels } from "minerender"; // umbrella re-export
import type { AssetSource } from "minerender"; // ensures AssetSource is re-exported from umbrella

/**
 * A hermetic AssetSource that resolves all paths against the current dev server
 * origin (root = ""), so fixtures under site/public/assets/ are used instead
 * of the live CDN at assets.mcasset.cloud.
 */
// localSource serves the bundled demo assets from the site origin so the showcase/e2e work offline;
// real usage relies on the default McAssetCloudSource (as shown in the snippets above/below).
const localSource: AssetSource = {
  root: "",
  resolve(p: string): string {
    return p.startsWith("/") ? p : `/${p}`;
  },
};

export const modelSnippet = `import { ModelRender } from "minerender/model";
const r = new ModelRender({}, document.querySelector("#canvas"));
await r.render(["block/stone"]);`;

export async function mountModel(container: HTMLElement): Promise<void> {
  container.dataset.testid = "example-model";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = modelSnippet;
  container.append(canvas, code);
  const r = new ModelRender({ source: localSource }, canvas);
  await r.render(["block/stone"]);
}

export const structureSnippet = `import { ModelRender } from "minerender/model";
import { parseNbt, structureToModels } from "minerender";
const root = await parseNbt(new Uint8Array(await (await fetch("/nbt/example.nbt")).arrayBuffer()));
const placements = structureToModels(root);
const r = new ModelRender({}, document.querySelector("#canvas"));
await r.render(placements.map((p) => ({ model: p.model, variant: p.variant, offset: p.position })));`;

export async function mountStructure(container: HTMLElement): Promise<void> {
  container.dataset.testid = "example-structure";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = structureSnippet;
  container.append(canvas, code);

  const buf = new Uint8Array(await (await fetch("/nbt/example.nbt")).arrayBuffer());
  const root = await parseNbt(buf);
  const placements = structureToModels(root);
  const r = new ModelRender({ source: localSource }, canvas);
  await r.render(
    placements.map((p) => ({ model: p.model, variant: p.variant, offset: p.position })),
  );
}
