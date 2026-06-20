// src/workers/modelWorker.ts
import { dispatch } from "./dispatch";
import type { WorkerRequest } from "./protocol";

// Worker entry. Vite bundles this via new Worker(new URL(...), { type: "module" }).
self.onmessage = (event: MessageEvent<WorkerRequest>): void => {
  void dispatch(event.data).then((response) => {
    (self as unknown as Worker).postMessage(response);
  });
};
