import { ModelRender, type ModelRenderOptions } from "minerender/model"; // alias -> ../src in dev
import { parseNbt, structureToModels, MC_VERSION } from "minerender"; // umbrella re-export
import type { AssetSource } from "minerender"; // ensures AssetSource is re-exported from umbrella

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

export const modelSnippet = `import { ModelRender } from "minerender/model";
const r = new ModelRender({}, document.querySelector("#canvas"));
await r.render(["block/stone"]);`;

export async function mountModel(container: HTMLElement): Promise<void> {
  // ?hermetic=1 → use localSource (offline fixtures); default → real CDN via McAssetCloudSource.
  const hermetic = new URLSearchParams(location.search).has("hermetic");

  container.dataset.testid = "example-model";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = modelSnippet;
  container.append(canvas, code);
  const r = new ModelRender(
    { ...(hermetic ? { source: localSource } : {}), controls: { autoRotate: !hermetic } },
    canvas,
  );
  await r.render(["block/stone"]);
}

// A real vanilla structure: the plains village small house (logs, planks, cobblestone,
// stair roof, door). Lives under data/ on the CDN; CORS-enabled.
const STRUCTURE_NBT = `https://assets.mcasset.cloud/${MC_VERSION}/data/minecraft/structure/village/plains/houses/plains_small_house_1.nbt`;

// Structure-generation markers with no visible block model — drop them.
const STRUCTURE_MARKERS = new Set(["jigsaw", "structure_void", "air"]);

export const structureSnippet = `import { ModelRender } from "minerender/model";
import { parseNbt, structureToModels } from "minerender";
const url = "${STRUCTURE_NBT}";
const root = await parseNbt(new Uint8Array(await (await fetch(url)).arrayBuffer()));
const placements = structureToModels(root).filter((p) => p.model !== "jigsaw");
const r = new ModelRender({}, document.querySelector("#canvas"));
await r.render(placements.map((p) => ({ model: p.model, variant: p.variant, offset: p.position })));`;

export async function mountStructure(container: HTMLElement): Promise<void> {
  // Default → real village-house structure from the CDN (resolved via McAssetCloudSource).
  // ?hermetic=1 → small local fixture + localSource (offline/e2e deterministic).
  const hermetic = new URLSearchParams(location.search).has("hermetic");

  container.dataset.testid = "example-structure";
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:400px";
  const code = document.createElement("pre");
  code.textContent = structureSnippet;
  container.append(canvas, code);

  const nbtUrl = hermetic ? "/nbt/example.nbt" : STRUCTURE_NBT;
  const root = await parseNbt(new Uint8Array(await (await fetch(nbtUrl)).arrayBuffer()));
  const placements = structureToModels(root).filter((p) => !STRUCTURE_MARKERS.has(p.model));

  // Frame the real structure (the local fixture keeps the default camera so its e2e
  // baseline is unchanged).
  let cameraOpt: ModelRenderOptions["camera"];
  if (!hermetic) {
    const xs = placements.map((p) => p.position[0]);
    const ys = placements.map((p) => p.position[1]);
    const zs = placements.map((p) => p.position[2]);
    const mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2;
    const cx = mid(xs);
    const cz = mid(zs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const span =
      Math.max(Math.max(...xs) - Math.min(...xs), maxY - minY, Math.max(...zs) - Math.min(...zs)) +
      16;
    const targetY = minY + (maxY - minY) * 0.4;
    cameraOpt = {
      type: "perspective",
      x: cx + span * 1.15,
      y: targetY + span * 0.45,
      z: cz + span * 1.15,
      target: [cx, targetY, cz],
    };
  }

  const r = new ModelRender(
    {
      ...(hermetic ? { source: localSource } : {}),
      controls: { autoRotate: !hermetic },
      ...(cameraOpt ? { camera: cameraOpt } : {}),
    },
    canvas,
  );
  await r.render(
    placements.map((p) => ({ model: p.model, variant: p.variant, offset: p.position })),
  );
}
