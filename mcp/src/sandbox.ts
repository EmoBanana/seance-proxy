import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { LIMITS, type Limits } from "./api.js";
import { SeanceError } from "./client.js";
import { NOT_A_FUNCTION, STOPPED, callLimit, ringLimit, type RunOutput, type Stop } from "./outcome.js";
import type { BridgeFn } from "./quickjs.js";
import type { ToParent, ToWorker, WorkerInput } from "./sandbox-worker.js";

export { TRUNCATED, cutBytes, type RunOutput } from "./outcome.js";

/** What the script can reach: three functions, bridged to the exchange client. Arguments arrive as strings or undefined. */
export interface SandboxApi {
  whoCanIRing(signal: AbortSignal): Promise<unknown>;
  ring(to: string | undefined, question: string | undefined, signal: AbortSignal): Promise<unknown>;
  requestLine(to: string | undefined, reason: string | undefined, signal: AbortSignal): Promise<unknown>;
}

/** How long past its interpreter-time budget a busy sandbox may run before the thread is killed (QuickJS's own interrupt
 * handler normally stops it first; this catches long native operations that never reach an interrupt check). */
const CPU_GRACE_MS = 250;

// The asyncify release build of QuickJS, compiled once per process and handed to each run's worker.
type Wasm = { compile(bytes: Uint8Array): Promise<WebAssembly.Module> };
let compiled: Promise<WebAssembly.Module> | undefined;
const wasmModule = () =>
  (compiled ??= (globalThis as unknown as { WebAssembly: Wasm }).WebAssembly.compile(
    readFileSync(fileURLToPath(import.meta.resolve("@jitl/quickjs-wasmfile-release-asyncify/wasm"))),
  ));

// Built: dist/sandbox-worker.js. From source (tests, tsx): src/sandbox-worker.ts through the tsx loader.
const fromSource = import.meta.url.endsWith(".ts");
const WORKER_URL = new URL(fromSource ? "./sandbox-worker.ts" : "./sandbox-worker.js", import.meta.url);

/** What a host-side failure may tell the script: a SeanceError's message, nothing else. */
const hostMessage = (e: unknown): string => (e instanceof SeanceError ? e.message : "The call failed.");

/**
 * Runs `code`, an async arrow function, in a fresh QuickJS sandbox inside a fresh worker thread, with `seance` and
 * `console.log` as its only way out. Inside, QuickJS enforces memory, interpreter time, call counts and output size.
 * Here, the parent enforces the hard limits: the thread is terminated at the wall-time limit, or when the interpreter has
 * been busy past its budget, whatever it is doing. Every ring goes through `api` and is counted here too.
 */
export async function runCode(code: string, api: SandboxApi, overrides: Partial<Limits> = {}): Promise<RunOutput> {
  const L: Limits = { ...LIMITS, ...overrides };
  if (typeof code !== "string" || !code.trim()) return { error: NOT_A_FUNCTION };
  if (code.length > L.maxCodeChars) return { error: `code can be at most ${L.maxCodeChars} characters.` };

  let mod: WebAssembly.Module;
  try {
    mod = await wasmModule();
  } catch {
    return { error: "The sandbox could not start." };
  }

  const abort = new AbortController();
  const input: WorkerInput = { code, limits: L, wasmModule: mod };
  let worker: Worker;
  try {
    worker = new Worker(WORKER_URL, {
      workerData: input,
      execArgv: fromSource ? ["--import", "tsx"] : [],
      // The worker's stdout and stderr are streams we drop, never the MCP protocol's stdout. It gets no environment.
      stdout: true,
      stderr: true,
      env: {},
      resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
    });
  } catch {
    return { error: "The sandbox could not start." };
  }
  worker.stdout.resume();
  worker.stderr.resume();

  return new Promise<RunOutput>((resolve) => {
    let done = false;
    let rings = 0;
    let others = 0;
    let busySince: number | undefined;
    let cpu = 0;
    let cpuTimer: NodeJS.Timeout | undefined;

    const finish = (out: RunOutput) => {
      if (done) return;
      done = true;
      clearTimeout(wall);
      clearTimeout(cpuTimer);
      abort.abort();
      void worker.terminate().catch(() => {});
      resolve(out);
    };
    const kill = (why: Stop) => finish({ error: STOPPED[why](L) });
    const wall = setTimeout(() => kill("wall"), L.wallMs);

    const send = (m: ToWorker) => {
      if (!done) worker.postMessage(m);
    };
    const call = (id: number, fn: BridgeFn, args: Array<string | undefined>) => {
      // Counted again here, outside the sandbox: the ninth ring never reaches the exchange.
      const over = fn === "ring" ? ++rings > L.maxRings && ringLimit(L) : ++others > L.maxOtherCalls && callLimit(L);
      if (over) return send({ t: "settle", id, ok: false, message: over });
      const p =
        fn === "ring" ? api.ring(args[0], args[1], abort.signal) : fn === "requestLine" ? api.requestLine(args[0], args[1], abort.signal) : api.whoCanIRing(abort.signal);
      p.then(
        (value) => send({ t: "settle", id, ok: true, value: JSON.parse(JSON.stringify(value ?? null)) }),
        (e: unknown) => send({ t: "settle", id, ok: false, message: hostMessage(e) }),
      );
    };

    worker.on("message", (m: ToParent) => {
      if (done) return;
      if (m.t === "busy") {
        if (m.on) {
          busySince = performance.now();
          cpuTimer = setTimeout(() => kill("cpu"), Math.max(0, L.cpuMs - cpu) + CPU_GRACE_MS);
        } else {
          if (busySince !== undefined) cpu += performance.now() - busySince;
          busySince = undefined;
          clearTimeout(cpuTimer);
        }
      } else if (m.t === "call") call(m.id, m.fn, m.args);
      else if (m.t === "done") finish(m.out);
    });
    worker.on("error", (e: Error & { code?: string }) => kill(e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "memory" : "crash"));
    worker.on("exit", () => kill("crash"));
  });
}
