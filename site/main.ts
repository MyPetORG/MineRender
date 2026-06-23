import "./styles.css";
import { mountSkin } from "./pages/skin";
import { mountModel, mountStructure } from "./pages/model";
import { mountEntity } from "./pages/entity";
import { mountGui } from "./pages/gui";
import { mountCombined } from "./pages/combined";
import { mountFeatures } from "./pages/features";
import { mountTileEntities } from "./pages/tileEntities";

const examples: Array<{ id: string; label: string; mount: (el: HTMLElement) => Promise<void> }> = [
  { id: "skin", label: "Skin", mount: mountSkin },
  { id: "model", label: "Model", mount: mountModel },
  { id: "structure", label: "Structure", mount: mountStructure },
  { id: "entity", label: "Entity", mount: mountEntity },
  { id: "gui", label: "GUI", mount: mountGui },
  { id: "combined", label: "Combined", mount: mountCombined },
  { id: "tileEntities", label: "Tile Entities", mount: mountTileEntities },
  { id: "features", label: "Features", mount: mountFeatures },
];

const app = document.getElementById("app")!;
const nav = document.getElementById("nav")!;
for (const ex of examples) {
  const a = document.createElement("a");
  a.href = `#${ex.id}`;
  a.textContent = ex.label;
  a.style.marginRight = "1rem";
  nav.appendChild(a);
}

async function route(): Promise<void> {
  const id = location.hash.slice(1) || examples[0]!.id;
  const ex = examples.find((e) => e.id === id) ?? examples[0]!;
  app.innerHTML = "";
  const section = document.createElement("section");
  section.className = "example";
  app.appendChild(section);
  await ex.mount(section);
}
window.addEventListener("hashchange", route);
route();
