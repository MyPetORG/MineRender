// site/pages/tileEntities.ts
// A grid of every block entity (chests, banners, skulls, shulkers, decorated pot, copper golem,
// dragon/piglin heads, …), each rendered separately. Their geometry + transforms are reconstructed
// at RUNTIME from Mojang's client.jar bytecode (src/formats/jarModel.ts) — nothing is bundled — so
// each tile also shows which Mojang class it was extracted from.
//
// A dense grid of live WebGL canvases is impossible (browsers cap ~16 contexts), so a small pool of
// reused renderers snapshots each entity to a static <img>; hovering a tile mounts a live render.
import { ModelRender, getTileEntity, loadTileEntities } from "minerender/model";

const CAMERA = { x: 22, y: 18, z: 28, target: [8, 8, 8] as [number, number, number] };
const POOL = 4;

const STYLE = `
.te-bar { position: sticky; top: 0; z-index: 5; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; padding: 10px 0; background: #15171c; }
.te-bar input { flex: 1 1 220px; min-width: 160px; padding: 6px 9px; background: #0f1115; border: 1px solid #333a46; border-radius: 6px; color: #fff; }
.te-bar .stat { opacity: .85; white-space: nowrap; }
.te-bar .stat b { color: #fff; }
.te-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.te-tile { position: relative; background: #0f1115; border: 1px solid #262b35; border-radius: 8px; padding: 6px; text-align: center; }
.te-tile.err { background: #2a1416; border-color: #5a2a2a; }
.te-tile .canvas { position: relative; width: 100%; height: 138px; background: radial-gradient(circle at 50% 40%, #2a2f3a 0%, #14161b 80%); border-radius: 5px; overflow: hidden; }
.te-tile .canvas img { width: 100%; height: 100%; object-fit: contain; }
.te-tile .canvas.live img { display: none; }
.te-tile .canvas.pending::after { content: "…"; position: absolute; inset: 0; display: grid; place-items: center; color: #4a5160; font-size: 22px; }
.te-tile .label { margin-top: 5px; font-size: 11px; word-break: break-all; opacity: .9; }
.te-tile .src { font-size: 10px; opacity: .55; margin-top: 2px; word-break: break-all; }
.te-tile .src.runtime { color: #6fb3ff; }
`;

interface Job {
  name: string;
  canvas: HTMLElement;
  tile: HTMLElement;
}

/** A short caption naming the Mojang class/renderer the geometry is extracted from. */
function sourceLabel(name: string): { text: string; runtime: boolean } {
  const geom = getTileEntity(name)?.source?.geom;
  if (!geom) return { text: "bundled (MineRender)", runtime: false };
  // Explicit spec names the model class; derived spec names the renderer it's discovered through.
  const label = "cls" in geom ? geom.cls.split("/").pop() : geom.renderer;
  return { text: `⮡ ${label}`, runtime: true };
}

// Dyeable block entities (banner, dyed shulker box) take colour as a render parameter (26.2 stores it
// as a data component, not a separate block); show one representative colour so the tile isn't blank.
function sampleColor(name: string): string | undefined {
  return getTileEntity(name)?.dye ? "red" : undefined;
}

export async function mountTileEntities(container: HTMLElement): Promise<void> {
  container.dataset.testid = "example-tile-entities";
  container.style.display = "block"; // override .example's 2-column grid — this page is full-width

  const style = document.createElement("style");
  style.textContent = STYLE;
  container.appendChild(style);

  const intro = document.createElement("p");
  intro.innerHTML =
    "Every block entity, rendered separately. Geometry + transforms are extracted at " +
    "<b>runtime from Mojang's client.jar bytecode</b> (nothing is bundled); the blue caption is the " +
    "source Mojang class. The first load fetches a handful of classes from Mojang's CDN and caches " +
    "them in IndexedDB, so later loads are instant.";
  intro.style.cssText = "opacity:.85;max-width:64ch";
  container.appendChild(intro);

  const bar = document.createElement("div");
  bar.className = "te-bar";
  bar.innerHTML =
    `<input type="search" placeholder="filter… (e.g. banner, skull, copper)" />` +
    `<span class="stat"><b id="te-done">0</b>/<b id="te-total">0</b> drawn</span>`;
  container.appendChild(bar);

  const grid = document.createElement("div");
  grid.className = "te-grid";
  container.appendChild(grid);

  // The block list is derived from Mojang's jar at runtime — fetch + build it before rendering the grid.
  const names = await loadTileEntities();
  const doneEl = bar.querySelector("#te-done")!;
  bar.querySelector("#te-total")!.textContent = String(names.length);

  const jobs: Job[] = names.map((name) => {
    const tile = document.createElement("div");
    tile.className = "te-tile";
    tile.dataset.name = name;
    const src = sourceLabel(name);
    tile.innerHTML =
      `<div class="canvas pending"></div>` +
      `<div class="label">${name}</div>` +
      `<div class="src ${src.runtime ? "runtime" : ""}">${src.text}</div>`;
    grid.appendChild(tile);
    const canvas = tile.querySelector<HTMLElement>(".canvas")!;
    attachHover(tile, canvas, name);
    return { name, canvas, tile };
  });

  bar.querySelector("input")!.addEventListener("input", (ev) => {
    const q = (ev.target as HTMLInputElement).value.trim().toLowerCase();
    for (const j of jobs) j.tile.style.display = !q || j.name.includes(q) ? "" : "none";
  });

  let done = 0;
  await runPool(jobs, () => (doneEl.textContent = String(++done)));
}

/** Hovering a tile mounts a live, auto-rotating render over its snapshot, disposed on leave. */
function attachHover(tile: HTMLElement, canvas: HTMLElement, name: string): void {
  let live: ModelRender | null = null;
  let host: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  tile.addEventListener("mouseenter", () => {
    timer = setTimeout(() => {
      if (live) return;
      host = document.createElement("div");
      host.style.cssText = "position:absolute;inset:0";
      canvas.appendChild(host);
      canvas.classList.add("live");
      live = new ModelRender(
        { pauseHidden: false, controls: { autoRotate: true }, camera: CAMERA },
        host,
      );
      void live.render([{ model: name, color: sampleColor(name) }]).catch(() => {});
    }, 130);
  });
  tile.addEventListener("mouseleave", () => {
    clearTimeout(timer);
    live?.dispose();
    live = null;
    host?.remove();
    host = null;
    canvas.classList.remove("live");
  });
}

/** A small pool of reused renderers draws each entity once and snapshots it to a static <img>. */
async function runPool(jobs: Job[], onDone: () => void): Promise<void> {
  let cursor = 0;
  const worker = async (): Promise<void> => {
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:-9999px;top:0;width:160px;height:160px";
    document.body.appendChild(host);
    const r = new ModelRender(
      { pauseHidden: false, controls: { autoRotate: false }, camera: CAMERA },
      host,
    );
    try {
      for (;;) {
        const job = jobs[cursor++];
        if (!job) break;
        try {
          await r.render([{ model: job.name, color: sampleColor(job.name) }]);
          const img = document.createElement("img");
          img.src = r.toImage(true); // preserveDrawingBuffer is on; trims transparent margins
          img.alt = job.name;
          job.canvas.classList.remove("pending");
          job.canvas.replaceChildren(img);
        } catch {
          job.tile.classList.add("err");
          job.canvas.classList.remove("pending");
        }
        onDone();
      }
    } finally {
      r.dispose();
      host.remove();
    }
  };
  await Promise.all(Array.from({ length: POOL }, worker));
}
