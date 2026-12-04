// One Code Mode run, in its own worker thread. The parent (sandbox.ts) owns the exchange client and the hard limits: it
// answers `call` messages and terminates this thread when the interpreter or wall time runs out.
import { parentPort, workerData } from "node:worker_threads";
import type { Limits } from "./api.js";
import type { RunOutput } from "./outcome.js";
import { BridgeError, runInQuickJs, type BridgeFn } from "./quickjs.js";

export interface WorkerInput {
  code: string;
  limits: Limits;
  wasmModule: WebAssembly.Module;
}

export type ToParent = { t: "busy"; on: boolean } | { t: "call"; id: number; fn: BridgeFn; args: Array<string | undefined> } | { t: "done"; out: RunOutput };
export type ToWorker = { t: "settle"; id: number; ok: true; value: unknown } | { t: "settle"; id: number; ok: false; message: string };

const port = parentPort;
if (!port) throw new Error("sandbox-worker must run as a worker thread");
const input = workerData as WorkerInput;
const post = (m: ToParent) => port.postMessage(m);

let next = 0;
const waiting = new Map<number, { resolve(v: unknown): void; reject(e: unknown): void }>();
port.on("message", (m: ToWorker) => {
  const w = waiting.get(m.id);
  if (!w) return;
  waiting.delete(m.id);
  if (m.ok) w.resolve(m.value);
  else w.reject(new BridgeError(m.message));
});

const out = await runInQuickJs(
  input.code,
  (fn, args) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve, reject });
      post({ t: "call", id, fn, args });
    }),
  input.limits,
  { wasmModule: input.wasmModule, onBusy: (on) => post({ t: "busy", on }) },
);
post({ t: "done", out });
port.close();
