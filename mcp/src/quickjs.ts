import {
  RELEASE_ASYNC,
  newQuickJSAsyncWASMModuleFromVariant,
  newVariant,
  type QuickJSAsyncContext,
  type QuickJSAsyncRuntime,
  type QuickJSDeferredPromise,
  type QuickJSHandle,
} from "quickjs-emscripten";
import type { Limits } from "./api.js";
import { NOT_A_FUNCTION, STOPPED, TRUNCATED, callLimit, cutBytes, ringLimit, utf8, type RunOutput, type Stop } from "./outcome.js";

export type BridgeFn = "whoCanIRing" | "ring" | "requestLine";
/** How the guest reaches the host. Rejects only with BridgeError, whose message is safe to show the script. */
export type Bridge = (fn: BridgeFn, args: Array<string | undefined>) => Promise<unknown>;

export class BridgeError extends Error {}

export interface QuickJsOptions {
  /** The compiled asyncify release build of QuickJS. Each run instantiates its own copy with its own memory. */
  wasmModule: WebAssembly.Module;
  /** Told when the interpreter starts and stops running, so a watchdog outside can enforce the interpreter-time limit. */
  onBusy?(busy: boolean): void;
}

/** QuickJS checks its own stack against this before the WebAssembly stack runs out (deep recursion fails as a guest error). */
const STACK_BYTES = 256 * 1024;
const MAX_ERROR_CHARS = 500;

type Wasm = { RuntimeError: ErrorConstructor };
const isEngineFailure = (e: unknown): boolean => e instanceof RangeError || e instanceof (globalThis as unknown as { WebAssembly: Wasm }).WebAssembly.RuntimeError;

/** QuickJS's own messages for its limits. */
function guestLimit(message: string): Stop | undefined {
  if (/^(InternalError: )?out of memory/i.test(message)) return "memory";
  if (/^(InternalError: )?stack overflow/i.test(message)) return "stack";
  if (/^(InternalError: )?interrupted/i.test(message)) return "cpu";
  return undefined;
}

/** One line, no stack, at most 500 characters. */
function oneLine(s: string): string {
  const first = (s.split(/\r?\n/)[0] ?? "").trim();
  return first.length > MAX_ERROR_CHARS ? `${first.slice(0, MAX_ERROR_CHARS - 1)}…` : first || "Error";
}

/** The result's JSON (made by the guest) as data, or its first 4 KB as a string ending in …[truncated]. Only JSON within
 * the cap is ever parsed on the host. */
function capResult(json: string | undefined, maxBytes: number): unknown {
  if (json === undefined) return null;
  if (utf8(json) <= maxBytes) return JSON.parse(json);
  return cutBytes(json, maxBytes - utf8(TRUNCATED)) + TRUNCATED;
}

const noop = () => {};

/**
 * Runs `code`, an async arrow function, in a fresh QuickJS runtime and context with `seance` and `console.log` as its only
 * way out. Enforces memory, interpreter time (interrupt handler), wall time between calls, call counts and output size.
 * Errors carry the message only. Runs inside the sandbox worker (see sandbox.ts), which adds the hard outer limits.
 */
export async function runInQuickJs(code: string, bridge: Bridge, L: Limits, opts: QuickJsOptions): Promise<RunOutput> {
  const started = performance.now();
  let runtime: QuickJSAsyncRuntime;
  let ctx: QuickJSAsyncContext;
  try {
    // Emscripten's print and printErr go nowhere: nothing in the sandbox may write to stdout or stderr.
    const variant = newVariant(RELEASE_ASYNC, { wasmModule: opts.wasmModule, emscriptenModule: { print: noop, printErr: noop } as never });
    const mod = await newQuickJSAsyncWASMModuleFromVariant(variant);
    runtime = mod.newRuntime();
    ctx = runtime.newContext();
  } catch {
    return { error: "The sandbox could not start." };
  }

  // Interpreter time: every synchronous entry into the VM is timed; waiting on the exchange is not.
  let cpu = 0;
  let sliceStart: number | undefined;
  let stop: Stop | undefined;
  const usedCpu = () => cpu + (sliceStart === undefined ? 0 : performance.now() - sliceStart);
  runtime.setMemoryLimit(L.memoryBytes);
  runtime.setMaxStackSize(STACK_BYTES);
  runtime.setInterruptHandler(() => {
    if (!stop && usedCpu() > L.cpuMs) stop = "cpu";
    if (!stop && performance.now() - started > L.wallMs) stop = "wall";
    return stop !== undefined;
  });
  const vm = <T>(fn: () => T): T => {
    const outer = sliceStart === undefined;
    if (outer) {
      sliceStart = performance.now();
      opts.onBusy?.(true);
    }
    try {
      return fn();
    } catch (e) {
      // A RangeError or RuntimeError from the WebAssembly engine itself: the VM is no longer trusted, so nothing else runs.
      if (isEngineFailure(e)) stop ??= "crash";
      throw e;
    } finally {
      if (outer && sliceStart !== undefined) {
        cpu += performance.now() - sliceStart;
        sliceStart = undefined;
        opts.onBusy?.(false);
      }
    }
  };

  let finished = false;
  let inFlight = 0;
  const settled: Array<{ deferred: QuickJSDeferredPromise; ok: boolean; value: unknown }> = [];
  const deferreds: QuickJSDeferredPromise[] = [];
  let wake: (() => void) | undefined;
  const poke = () => {
    const w = wake;
    wake = undefined;
    w?.();
  };

  const logs: string[] = [];
  let logBytes = 0;
  let logsFull = false;
  const addLog = (line: string) => {
    if (logsFull) return;
    const b = utf8(line);
    if (logBytes + b + utf8(TRUNCATED) <= L.maxOutputBytes) {
      logs.push(line);
      logBytes += b;
      return;
    }
    const room = L.maxOutputBytes - logBytes - utf8(TRUNCATED);
    if (room > 0) logs.push(cutBytes(line, room));
    logs.push(TRUNCATED);
    logsFull = true;
  };

  let rings = 0;
  let others = 0;
  let jsonParse: QuickJSHandle | undefined;
  let jsonStringify: QuickJSHandle | undefined;

  const toGuest = (v: unknown): QuickJSHandle => {
    const s = ctx.newString(JSON.stringify(v ?? null));
    try {
      return ctx.unwrapResult(ctx.callFunction(jsonParse!, ctx.undefined, s));
    } finally {
      s.dispose();
    }
  };
  const readString = (h: QuickJSHandle | undefined): string | undefined => (h && ctx.typeof(h) === "string" ? ctx.getString(h) : undefined);

  /** A `seance.*` function: reads string arguments only (no guest code runs for the host), counts the call, returns a guest promise. */
  const bridged = (name: BridgeFn) =>
    ctx.newFunction(name, (...args) => {
      const strings = args.slice(0, 2).map(readString);
      const deferred = ctx.newPromise();
      const over = name === "ring" ? ++rings > L.maxRings && ringLimit(L) : ++others > L.maxOtherCalls && callLimit(L);
      if (over) {
        const err = ctx.newError(over);
        deferred.reject(err);
        err.dispose();
        return deferred.handle;
      }
      deferreds.push(deferred);
      inFlight++;
      let p: Promise<unknown>;
      try {
        p = bridge(name, strings);
      } catch (e) {
        p = Promise.reject(e);
      }
      p.then(
        (value) => ({ ok: true, value }),
        (value: unknown) => ({ ok: false, value }),
      ).then((s) => {
        if (finished) return;
        inFlight--;
        settled.push({ deferred, ...s });
        poke();
      });
      return deferred.handle;
    });

  const errorOf = (h: QuickJSHandle): string => {
    if (stop) return STOPPED[stop](L);
    let raw: unknown;
    try {
      raw = vm(() => ctx.dump(h));
    } catch {
      return STOPPED[stop ?? "crash"](L);
    }
    const message = raw && typeof raw === "object" && "message" in raw ? String((raw as { message: unknown }).message) : String(raw);
    const limit = guestLimit(message);
    return limit ? STOPPED[limit](L) : oneLine(message);
  };

  const wall = setTimeout(
    () => {
      stop ??= "wall";
      poke();
    },
    Math.max(0, L.wallMs - (performance.now() - started)),
  );

  const finish = (out: RunOutput): RunOutput => {
    finished = true;
    clearTimeout(wall);
    try {
      for (const d of deferreds) if (d.alive) d.dispose();
      jsonParse?.dispose();
      jsonStringify?.dispose();
      ctx.dispose();
      runtime.dispose();
    } catch {
      // A run that ended badly can leave objects behind. The whole WebAssembly instance is dropped either way.
    }
    return out;
  };

  try {
    // The only globals added: `seance` and `console.log`. QuickJS has no fetch, timers, require, process, std, os or loader.
    vm(() => {
      jsonParse = ctx.unwrapResult(ctx.evalCode("JSON.parse"));
      jsonStringify = ctx.unwrapResult(ctx.evalCode("JSON.stringify"));
      const seance = ctx.newObject();
      for (const name of ["whoCanIRing", "ring", "requestLine"] as const) {
        const f = bridged(name);
        ctx.setProp(seance, name, f);
        f.dispose();
      }
      ctx.setProp(ctx.global, "seance", seance);
      seance.dispose();
      const consoleObj = ctx.newObject();
      const log = ctx.newFunction("log", (...args) => {
        if (logsFull) return;
        const parts = args.map((h) => {
          if (ctx.typeof(h) === "string") return ctx.getString(h);
          try {
            const v = ctx.dump(h);
            if (typeof v === "string") return v;
            return JSON.stringify(v) ?? String(v);
          } catch (e) {
            if (isEngineFailure(e)) stop ??= "crash";
            return "[unprintable]";
          }
        });
        addLog(parts.join(" "));
      });
      ctx.setProp(consoleObj, "log", log);
      log.dispose();
      ctx.setProp(ctx.global, "console", consoleObj);
      consoleObj.dispose();
    });

    const fnResult = vm(() => ctx.evalCode(`(${code}\n)`, "script.js"));
    if (fnResult.error) {
      const msg = errorOf(fnResult.error);
      fnResult.error.dispose();
      return finish({ error: msg });
    }
    const fn = fnResult.value;
    if (ctx.typeof(fn) !== "function") {
      fn.dispose();
      return finish({ error: NOT_A_FUNCTION });
    }
    const called = vm(() => ctx.callFunction(fn, ctx.undefined));
    fn.dispose();
    if (called.error) {
      const msg = errorOf(called.error);
      called.error.dispose();
      return finish({ error: msg });
    }
    const promise = called.value;

    // Pump: hand settlements back, run the jobs they unblock, until the script's promise settles or a limit stops it.
    let lastJobError: string | undefined;
    for (;;) {
      for (const s of settled.splice(0)) {
        vm(() => {
          const h = s.ok ? toGuest(s.value) : ctx.newError(s.value instanceof BridgeError ? s.value.message : "The call failed.");
          if (s.ok) s.deferred.resolve(h);
          else s.deferred.reject(h);
          h.dispose();
        });
      }
      const jobs = vm(() => runtime.executePendingJobs());
      if (jobs.error) {
        lastJobError = errorOf(jobs.error);
        jobs.error.dispose();
      }
      if (stop) return finish({ error: STOPPED[stop](L) });

      const state = ctx.getPromiseState(promise);
      if (state.type === "fulfilled") {
        // The guest serialises its own result, so a getter, a toJSON or a deep object costs it, not the host.
        const r = vm(() => ctx.callFunction(jsonStringify!, ctx.undefined, state.value));
        if (!state.notAPromise) state.value.dispose();
        promise.dispose();
        if (r.error) {
          const msg = errorOf(r.error);
          r.error.dispose();
          return finish({ error: msg.startsWith("Stopped: ") ? msg : `The result is not JSON-serialisable: ${msg}` });
        }
        const json = ctx.typeof(r.value) === "string" ? ctx.getString(r.value) : undefined;
        r.value.dispose();
        return finish({ result: capResult(json, L.maxOutputBytes), logs });
      }
      if (state.type === "rejected") {
        const msg = errorOf(state.error);
        state.error.dispose();
        promise.dispose();
        return finish({ error: msg });
      }
      if (inFlight === 0 && settled.length === 0) return finish({ error: lastJobError ?? "The script's promise never settled." });
      await new Promise<void>((r) => {
        wake = r;
        if (settled.length || stop) poke();
      });
      const after = stop as Stop | undefined; // the wall timer may have set it while we waited
      if (after) return finish({ error: STOPPED[after](L) });
    }
  } catch (e) {
    if (stop) return finish({ error: STOPPED[stop](L) });
    // An unwrapped guest error (QuickJS ran out of memory while we were handing it a value, for example).
    const m = e instanceof Error && !isEngineFailure(e) ? guestLimit(e.message) : undefined;
    return finish({ error: STOPPED[m ?? "crash"](L) });
  }
}
