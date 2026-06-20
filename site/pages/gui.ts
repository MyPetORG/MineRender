import { GuiRender } from "minerender/gui"; // alias -> ../src in dev
import type { AssetSource } from "minerender";

// localSource serves the bundled demo assets from the site origin so the showcase/e2e
// work offline; real usage relies on the default McAssetCloudSource (as shown in the snippet below).
const localSource: AssetSource = {
  root: "",
  resolve(p: string): string {
    return p.startsWith("/") ? p : `/${p}`;
  },
};

export const guiSnippet = `import { GuiRender } from "minerender/gui";
const r = new GuiRender({}, document.querySelector("#canvas"));
await r.render([
  { texture: "gui/container/crafting_table" },
  { texture: "item/apple", pos: GuiRender.inventorySlot(0,
      GuiRender.Positions.container.crafting_table.left_origin,
      GuiRender.Positions.container.crafting_table.item_offset, 3) },
]);`;

export async function mountGui(container: HTMLElement): Promise<void> {
  container.dataset.testid = "example-gui";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = guiSnippet;
  container.append(canvas, code);
  const ct = GuiRender.Positions.container.crafting_table;
  const r = new GuiRender({ source: localSource }, canvas);
  await r.render([
    { texture: "gui/container/crafting_table" },
    {
      texture: "item/apple",
      pos: GuiRender.inventorySlot(0, ct.left_origin!, ct.item_offset!, 3),
    },
  ]);
}
