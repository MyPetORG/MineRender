// src/workers/protocol.ts
import type { ModelJson, ResolvedModel } from "../formats/model";
import type { ElementGeometry } from "../formats/elements";
import type { BlockPlacement, NbtRoot } from "../formats/nbt";

export interface ResolveModelRequest {
  id: number;
  kind: "resolveModel";
  name: string;
  /** Preloaded name -> json map so the worker performs no I/O. */
  models: Record<string, ModelJson>;
}
export interface ElementsRequest {
  id: number;
  kind: "elements";
  resolved: ResolvedModel;
}
export interface StructureRequest {
  id: number;
  kind: "structure";
  root: NbtRoot;
}
export interface SchematicRequest {
  id: number;
  kind: "schematic";
  root: NbtRoot;
  idsToNames: { blocks: Record<string, string> };
}

export type WorkerRequest =
  | ResolveModelRequest
  | ElementsRequest
  | StructureRequest
  | SchematicRequest;

export interface WorkerResponseOk {
  id: number;
  ok: true;
  result: ResolvedModel | ElementGeometry[] | BlockPlacement[];
}
export interface WorkerResponseErr {
  id: number;
  ok: false;
  error: string;
}
export type WorkerResponse = WorkerResponseOk | WorkerResponseErr;
