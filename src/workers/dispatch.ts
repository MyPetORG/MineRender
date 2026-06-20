// src/workers/dispatch.ts
import { resolveModel } from "../formats/model";
import { elementsToGeometries } from "../formats/elements";
import { structureToModels } from "../formats/nbt";
import type { WorkerRequest, WorkerResponse } from "./protocol";

export async function dispatch(req: WorkerRequest): Promise<WorkerResponse> {
  try {
    switch (req.kind) {
      case "resolveModel": {
        const result = await resolveModel(req.name, async (n) => {
          const json = req.models[n];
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
    }
  } catch (err) {
    return { id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
