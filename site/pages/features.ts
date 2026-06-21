// Showcase for the recently-added capabilities (core: shadows, SSAA, lifecycle events;
// model: per-instance visibility, item-display poses, water/lava). Always loads real CDN
// assets — there is no hermetic/e2e variant for this page.
import { ModelRender } from "minerender/model";
import { parseNbt, structureToModels } from "minerender";

const STRUCTURE_NBT =
  "https://assets.mcasset.cloud/1.20/data/minecraft/structures/village/plains/houses/plains_small_house_1.nbt";
const MARKERS = new Set(["jigsaw", "structure_void", "air"]);

type Placement = { model: string; variant: string; position: [number, number, number] };

async function houseModels(): Promise<Placement[]> {
  const root = await parseNbt(new Uint8Array(await (await fetch(STRUCTURE_NBT)).arrayBuffer()));
  return (structureToModels(root) as Placement[]).filter((p) => !MARKERS.has(p.model));
}

function frame(placements: Placement[]) {
  const xs = placements.map((p) => p.position[0]);
  const ys = placements.map((p) => p.position[1]);
  const zs = placements.map((p) => p.position[2]);
  const mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2;
  const cx = mid(xs);
  const cz = mid(zs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span =
    Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), maxY - minY) +
    16;
  return { cx, cz, minY, maxY, span };
}

function card(container: HTMLElement, title: string, desc: string): HTMLElement {
  const div = document.createElement("div");
  div.className = "feature";
  const h = document.createElement("h3");
  h.textContent = title;
  const p = document.createElement("p");
  p.innerHTML = desc;
  div.append(h, p);
  container.appendChild(div);
  return div;
}

function canvasEl(parent: HTMLElement, widthPct = 100): HTMLElement {
  const c = document.createElement("div");
  c.className = "fcanvas";
  c.style.cssText = `width:${widthPct === 100 ? "100%" : widthPct + "%"};display:inline-block;vertical-align:top`;
  parent.appendChild(c);
  return c;
}

export async function mountFeatures(container: HTMLElement): Promise<void> {
  container.className = "features"; // drop the default 2-column .example grid

  // 1 — Soft contact shadows
  {
    const c = card(
      container,
      "Soft contact shadows",
      "<code>shadows: true</code> — a DirectionalLight casts onto a ShadowMaterial ground (auto-framed to the content). A faint radial floor lets the shadow read even on a dark canvas. Blocks keep their flat-shaded look.",
    );
    const placements = await houseModels();
    const f = frame(placements);
    const r = new ModelRender(
      {
        shadows: true,
        controls: { autoRotate: true },
        camera: {
          x: f.cx + f.span * 1.2,
          y: f.maxY + f.span * 0.5,
          z: f.cz + f.span * 1.3,
          target: [f.cx, f.minY, f.cz],
        },
      },
      canvasEl(c),
    );
    await r.render(
      placements.map((p) => ({ model: p.model, variant: p.variant, offset: p.position })),
    );
  }

  // 2 — SSAA (off vs on)
  {
    const c = card(
      container,
      "SSAA anti-aliasing",
      "<code>ssaa: true</code> renders through an EffectComposer + SSAARenderPass. Left: off (MSAA only). Right: on — smoother silhouette edges.",
    );
    const cam = { x: 22, y: 16, z: 22, target: [0, 0, 0] as [number, number, number] };
    for (const on of [false, true]) {
      const r = new ModelRender(
        { ssaa: on, controls: { autoRotate: true }, camera: cam },
        canvasEl(c, 49),
      );
      await r.render(["diamond_block"]);
    }
  }

  // 3 — Item-display poses
  {
    const c = card(
      container,
      "Item-display poses",
      '<code>display: "gui"</code> applies the model\'s named pose (translation/rotation/scale) from its <code>display</code> block. Left: plain front-on. Right: the classic isometric inventory pose.',
    );
    const cam = { x: 0, y: 0, z: 34, target: [0, 0, 0] as [number, number, number] };
    await new ModelRender({ controls: { autoRotate: false }, camera: cam }, canvasEl(c, 49)).render(
      ["block/stone"],
    );
    await new ModelRender({ controls: { autoRotate: false }, camera: cam }, canvasEl(c, 49)).render(
      [{ model: "block/stone", display: "gui" }],
    );
  }

  // 4 — Water & lava
  {
    const c = card(
      container,
      "Water & lava",
      "Liquids have no model file, so they normally render nothing. MineRender substitutes a synthetic cube using the animated <code>*_still</code> texture (water is biome-tinted blue).",
    );
    const r = new ModelRender(
      { controls: { autoRotate: true }, camera: { x: 32, y: 22, z: 32, target: [0, 0, 0] } },
      canvasEl(c),
    );
    await r.render([
      { model: "water", offset: [-12, 0, 0] },
      { model: "lava", offset: [12, 0, 0] },
    ]);
  }

  // 5 — Per-instance visibility (interactive)
  {
    const c = card(
      container,
      "Per-instance visibility",
      "<code>setVisibilityAt(x, y, z, visible)</code> hides an instance by collapsing its matrix to zero scale — peel a structure apart without rebuilding it.",
    );
    const placements = await houseModels();
    const f = frame(placements);
    const r = new ModelRender(
      {
        controls: { autoRotate: true },
        camera: {
          x: f.cx + f.span * 1.2,
          y: f.maxY + f.span * 0.5,
          z: f.cz + f.span * 1.3,
          target: [f.cx, (f.minY + f.maxY) / 2, f.cz],
        },
      },
      canvasEl(c),
    );
    await r.render(
      placements.map((p) => ({ model: p.model, variant: p.variant, offset: p.position })),
    );
    const roof = placements.filter((p) => p.position[1] > f.minY + (f.maxY - f.minY) * 0.55);
    let hidden = false;
    const btn = document.createElement("button");
    btn.textContent = "Hide roof";
    btn.onclick = () => {
      hidden = !hidden;
      for (const p of roof) r.setVisibilityAt(p.position[0], p.position[1], p.position[2], !hidden);
      btn.textContent = hidden ? "Show roof" : "Hide roof";
    };
    c.appendChild(document.createElement("br"));
    c.appendChild(btn);
  }

  // 6 — Render lifecycle events
  {
    const c = card(
      container,
      "Render lifecycle events",
      "Every renderer fires a bubbling <code>${type}Render</code> CustomEvent on its element when <code>render()</code> finishes — react to “the render is ready” without polling.",
    );
    const cv = canvasEl(c);
    const status = document.createElement("div");
    status.style.cssText = "font-family:monospace;margin-top:.5rem;color:#070";
    status.textContent = "⏳ rendering…";
    cv.addEventListener("modelRender", (e) => {
      const d = (e as CustomEvent).detail;
      status.textContent = `✓ modelRender fired — detail.models = ${JSON.stringify(d.models)}`;
    });
    c.appendChild(status);
    const r = new ModelRender(
      { controls: { autoRotate: true }, camera: { x: 22, y: 16, z: 22, target: [0, 0, 0] } },
      cv,
    );
    await r.render(["grass_block"]);
  }
}
