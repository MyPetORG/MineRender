// src/workers/client.ts
import { dispatch } from "./dispatch";
import type { WorkerRequest, WorkerResponse } from "./protocol";

/** Distributive Omit — distributes over union members so discriminated unions work correctly. */
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

export interface ModelWorkerClient {
  send(req: DistributiveOmit<WorkerRequest, "id">): Promise<WorkerResponse>;
  dispose(): void;
}

let nextId = 1;

/** Synchronous in-process fallback (IIFE build / worker-less environments). */
export class InlineModelClient implements ModelWorkerClient {
  send(req: DistributiveOmit<WorkerRequest, "id">): Promise<WorkerResponse> {
    return dispatch({ ...req, id: nextId++ } as WorkerRequest);
  }
  dispose(): void {
    /* no-op */
  }
}

/** Real native Worker, correlating responses by id. */
export class WorkerModelClient implements ModelWorkerClient {
  private readonly worker: Worker;
  private readonly pending = new Map<number, (r: WorkerResponse) => void>();

  constructor() {
    this.worker = new Worker(new URL("./modelWorker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>): void => {
      const resolve = this.pending.get(event.data.id);
      if (resolve) {
        this.pending.delete(event.data.id);
        resolve(event.data);
      }
    };
  }

  send(req: DistributiveOmit<WorkerRequest, "id">): Promise<WorkerResponse> {
    const id = nextId++;
    return new Promise<WorkerResponse>((resolve) => {
      this.pending.set(id, resolve);
      this.worker.postMessage({ ...req, id } as WorkerRequest);
    });
  }

  dispose(): void {
    this.worker.terminate();
    this.pending.clear();
  }
}

export function createModelClient(useWorker: boolean): ModelWorkerClient {
  if (useWorker && typeof Worker !== "undefined") {
    return new WorkerModelClient();
  }
  return new InlineModelClient();
}
