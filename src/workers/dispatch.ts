// src/workers/dispatch.ts
import { resolveModel } from "../formats/model";
import { elementsToGeometries } from "../formats/elements";
import { structureToModels, schematicToModels } from "../formats/nbt";
import { normalizeName } from "../assets/source";
import type { WorkerRequest, WorkerResponse } from "./protocol";

export async function dispatch(req: WorkerRequest): Promise<WorkerResponse> {
  try {
    switch (req.kind) {
      case "resolveModel": {
        const result = await resolveModel(req.name, async (n) => {
          // Parent refs in real vanilla models carry the "minecraft:" namespace
          // (e.g. "minecraft:block/cube_all") while the preloaded map is keyed by
          // normalized names — normalize the lookup so namespaced parents resolve.
          const json = req.models[normalizeName(n)];
          if (!json) throw new Error(`Missing model in worker payload: ${n}`);
          return json;
        });
        return { id: req.id, ok: true, result };
      }
      case "elements": {
        return { id: req.id, ok: true, result: elementsToGeometries(req.resolved) };
      }
      case "structure": {
        return { id: req.id, ok: true, result: structureToModels(req.root) };
      }
      case "schematic": {
        return { id: req.id, ok: true, result: schematicToModels(req.root, req.idsToNames) };
      }
      default: {
        const _exhaustive: never = req;
        void _exhaustive;
        return { id: (req as { id: number }).id, ok: false, error: "Unknown request kind" };
      }
    }
  } catch (err) {
    return { id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
