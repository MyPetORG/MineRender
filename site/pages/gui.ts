import { GuiRender, inventoryBlockCameraOptions } from "minerender/gui"; // alias -> ../src in dev
import { ModelRender } from "minerender/model"; // alias -> ../src in dev
import type { AssetSource } from "minerender";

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

export const guiSnippet = `import { GuiRender } from "minerender/gui";
const r = new GuiRender({}, document.querySelector("#canvas"));
const items = new Map([
  [0, { material: "NAME_TAG" }],   // item  → flat texture
  [1, { material: "STONE" }],      // block → 3D render-to-texture
]);
await r.renderContainer({ rows: 6 }, items);`;

export async function mountGui(container: HTMLElement): Promise<void> {
  // ?hermetic=1 → use localSource (offline fixtures); default → real CDN via McAssetCloudSource.
  const hermetic = new URLSearchParams(location.search).has("hermetic");

  container.dataset.testid = "example-gui";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = guiSnippet;
  container.append(canvas, code);

  // In hermetic mode (e2e) we use materials that have local fixture assets.
  // In live mode we use the canonical NAME_TAG + RED_BED pair from the snippet.
  const items = hermetic
    ? new Map([
        [0, { material: "NAME_TAG" }],  // item  → flat texture (fixture: item/name_tag.png)
        [1, { material: "STONE" }],     // block → 3D render-to-texture (fixture: block/stone)
      ])
    : new Map([
        [0, { material: "NAME_TAG" }],  // item  → flat texture
        [1, { material: "RED_BED" }],   // block → 3D render-to-texture
      ]);
  const r = new GuiRender(hermetic ? { source: localSource } : {}, canvas);
  await r.renderContainer({ rows: 6 }, items);
  r.highlightSlot(10);
  r.regionRect({ col: 0, row: 5, width: 5, height: 1 });

  // Slot event indicator — for e2e hit-testing smoke test.
  const slotIndicator = document.createElement("div");
  slotIndicator.dataset.testid = "gui-last-slot";
  slotIndicator.textContent = "";
  container.append(slotIndicator);

  r.onSlotClick((i) => {
    slotIndicator.textContent = String(i);
  });
  r.onSlotHover((i) => {
    if (i !== null) slotIndicator.dataset.hover = String(i);
    else delete slotIndicator.dataset.hover;
  });

  // Block icon example — sibling section so it doesn't nest inside example-gui's testid.
  const blockSection = document.createElement("div");
  blockSection.dataset.testid = "example-gui-block";
  blockSection.style.cssText = "margin-top:2rem";

  const blockLabel = document.createElement("p");
  blockLabel.textContent = "Block icon (3D render-to-texture — stone):";
  blockSection.appendChild(blockLabel);

  const blockCanvas = document.createElement("div");
  blockCanvas.style.cssText = "width:96px;height:96px";
  blockSection.appendChild(blockCanvas);
  // Append as a sibling of container, not inside it, to keep testids non-overlapping.
  if (!container.parentElement) {
    throw new Error("mountGui: container must be mounted before adding the block example");
  }
  container.parentElement.appendChild(blockSection);

  const mr = new ModelRender(
    { ...inventoryBlockCameraOptions(96), ...(hermetic ? { source: localSource } : {}) },
    blockCanvas,
  );
  await mr.render(["block/stone"]);
}
