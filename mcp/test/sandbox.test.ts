import { describe, expect, it } from "vitest";
import { EXAMPLE, LIMITS } from "../src/api.js";
import { SeanceError } from "../src/client.js";
import { TRUNCATED, runCode, type RunOutput, type SandboxApi } from "../src/sandbox.js";

const ANSWERS: Record<string, string> = { "@secops": "COMPLIANT", "@devops": "QUOTE_RM12K" };

function fakeApi(over: Partial<SandboxApi> = {}) {
  const rings: Array<[unknown, unknown]> = [];
  const signals: AbortSignal[] = [];
  const api: SandboxApi = {
    whoCanIRing: async () => [{ agent: "@secops", status: "OPEN", replies: ["COMPLIANT", "NOT_COMPLIANT"], bitsLeft: "12.00", questions: [] }],
    ring: async (to, question, signal) => {
      rings.push([to, question]);
      signals.push(signal);
      return { stamp: "DELIVERED", answer: ANSWERS[String(to)] ?? null, bitsLeft: "10.41" };
    },
    requestLine: async () => ({ status: "REQUESTED" }),
    ...over,
  };
  return { api, rings, signals };
}

const bytes = (s: string) => Buffer.byteLength(s, "utf8");
const errorOf = (o: RunOutput) => ("error" in o ? o.error : undefined);
/** Nothing that looks like a host stack frame, a file path or a module. */
const noHostDetail = (o: RunOutput) => {
  const s = JSON.stringify(o);
  expect(s).not.toMatch(/\bat\s+\S+\s*\(|\n\s+at |node_modules|\.ts:\d|\.js:\d|file:\/\/|\/projects\/|wasm-function/);
};

describe("Code Mode sandbox: the example", () => {
  it("rings both agents and returns only the verdict and the quote", async () => {
    const { api, rings } = fakeApi();
    const out = await runCode(EXAMPLE, api);
    expect(out).toEqual({ result: { verdict: "GO", quote: "QUOTE_RM12K" }, logs: [] });
    expect(rings).toEqual([
      ["@secops", "is our EU environment compliant?"],
      ["@devops", "what should we quote for 500 users in the EU at 99.9% uptime?"],
    ]);
  });

  it("captures console.log and supports Promise.all", async () => {
    const { api } = fakeApi();
    const out = await runCode(
      `async () => {
        const [a, b] = await Promise.all([seance.ring("@secops", "q1"), seance.ring("@devops", "q2")]);
        console.log("got", a.answer, { b: b.answer }, 3);
        return [a.answer, b.answer];
      }`,
      api,
    );
    expect(out).toEqual({ result: ["COMPLIANT", "QUOTE_RM12K"], logs: ['got COMPLIANT {"b":"QUOTE_RM12K"} 3'] });
  });

  it("bridges whoCanIRing and requestLine", async () => {
    const { api } = fakeApi();
    const out = await runCode(`async () => { const l = await seance.whoCanIRing(); const r = await seance.requestLine("@finops", "a reason"); return [l[0].agent, r.status]; }`, api);
    expect(out).toEqual({ result: ["@secops", "REQUESTED"], logs: [] });
  });
});

describe("Code Mode sandbox: no host access", () => {
  it.each([
    ["fetch", `async () => fetch("https://example.com")`],
    ["require", `async () => require("node:fs")`],
    ["process", `async () => process.env`],
    ["the Function constructor", `async () => globalThis.constructor.constructor("return process")()`],
    ["the Function constructor on an arrow", `async () => (() => {}).constructor("return process.mainModule")()`],
    ["setTimeout", `async () => new Promise((r) => setTimeout(r, 10))`],
    ["Buffer", `async () => Buffer.from("x")`],
  ])("%s fails", async (_name, code) => {
    const { api, rings } = fakeApi();
    const out = await runCode(code, api);
    expect(errorOf(out)).toMatch(/is not defined/);
    expect(rings).toEqual([]);
    noHostDetail(out);
  });

  it("dynamic import fails (no module loader)", async () => {
    const out = await runCode(`async () => { const fs = await import("node:fs"); return typeof fs.readFileSync; }`, fakeApi().api);
    expect(out).toHaveProperty("error");
    noHostDetail(out);
  });

  it("the only globals added are seance and console, and console only has log", async () => {
    const out = await runCode(
      `async () => ({ keys: Object.keys(globalThis).sort(), console: Object.keys(console), seance: Object.keys(seance).sort(),
         types: [typeof fetch, typeof require, typeof process, typeof setTimeout, typeof setInterval, typeof queueMicrotask, typeof XMLHttpRequest, typeof WebAssembly, typeof std, typeof os] })`,
      fakeApi().api,
    );
    expect(out).toEqual({
      result: { keys: ["console", "seance"], console: ["log"], seance: ["requestLine", "ring", "whoCanIRing"], types: Array(10).fill("undefined") },
      logs: [],
    });
  });

  it("every run gets a fresh context", async () => {
    const { api } = fakeApi();
    await runCode(`async () => { globalThis.leak = 42; seance.ring = () => "hijacked"; return 1; }`, api);
    const out = await runCode(`async () => [typeof leak, typeof seance.ring("@secops", "q").then]`, api);
    expect(out).toEqual({ result: ["undefined", "function"], logs: [] });
  });

  it("the bridge passes only strings to the host", async () => {
    const { api, rings } = fakeApi({
      ring: async (to, question) => {
        rings.push([to, question]);
        return { stamp: "DELIVERED", answer: null, bitsLeft: null };
      },
    });
    await runCode(`async () => seance.ring({ toString() { while (true) {} } }, ["x"])`, api);
    expect(rings).toEqual([[undefined, undefined]]);
  });
});

describe("Code Mode sandbox: limits", () => {
  it("interrupts an infinite loop", async () => {
    const t = performance.now();
    const out = await runCode(`async () => { while (true) {} }`, fakeApi().api, { cpuMs: 300 });
    expect(errorOf(out)).toBe("Stopped: the script used more than 0.3 s of interpreter time.");
    expect(performance.now() - t).toBeLessThan(3000);
  });

  it("kills the sandbox thread when a slow built-in keeps the interpreter busy past its budget", async () => {
    // Few bytecodes, each a long native call: QuickJS's interrupt check rarely runs, so the parent's watchdog ends it.
    const t = performance.now();
    const out = await runCode(`async () => { for (;;) "x".repeat(1 << 22).length; }`, fakeApi().api, { cpuMs: 300 });
    expect(errorOf(out)).toBe("Stopped: the script used more than 0.3 s of interpreter time.");
    expect(performance.now() - t).toBeLessThan(3000);
    expect(await runCode(`async () => "still here"`, fakeApi().api)).toEqual({ result: "still here", logs: [] });
  });

  it("interrupts an infinite loop that starts after a ring", async () => {
    const out = await runCode(`async () => { await seance.ring("@secops", "q"); for (;;) {} }`, fakeApi().api, { cpuMs: 300 });
    expect(errorOf(out)).toMatch(/interpreter time/);
  });

  it("the default interpreter limit is 5 s and time spent waiting on calls does not count", async () => {
    expect(LIMITS.cpuMs).toBe(5000);
    const slow = fakeApi({ ring: () => new Promise((r) => setTimeout(() => r({ stamp: "DELIVERED", answer: "YES", bitsLeft: "1.00" }), 600)) });
    const out = await runCode(`async () => (await seance.ring("@finops", "q")).answer`, slow.api, { cpuMs: 300 });
    expect(out).toEqual({ result: "YES", logs: [] });
  });

  it("stops over-allocation at the 32 MB memory cap", async () => {
    expect(LIMITS.memoryBytes).toBe(32 * 1024 * 1024);
    for (const grow of [`a.push(new ArrayBuffer(1 << 20))`, `a.push({ n: a.length, s: "k" + a.length })`]) {
      const out = await runCode(`async () => { const a = []; while (true) ${grow}; }`, fakeApi().api);
      expect(errorOf(out)).toBe("Stopped: the script used more than 32 MB of memory.");
    }
  });

  it("stops deep recursion without crashing the host, and the next run still works", async () => {
    const out = await runCode(`async () => { const f = (n) => f(n + 1) + 1; return f(0); }`, fakeApi().api);
    expect(errorOf(out)).toMatch(/^Stopped: /);
    noHostDetail(out);
    const deep = await runCode(`async () => { let o = {}; for (let i = 0; i < 100000; i++) o = { o }; return o; }`, fakeApi().api);
    expect(errorOf(deep)).toMatch(/^Stopped: /);
    noHostDetail(deep);
    expect(await runCode(`async () => 1 + 1`, fakeApi().api)).toEqual({ result: 2, logs: [] });
  });

  it("refuses the ninth ring", async () => {
    const { api, rings } = fakeApi();
    const out = await runCode(
      `async () => {
        const got = [];
        for (let i = 1; i <= 9; i++) {
          try { got.push((await seance.ring("@secops", "q" + i)).stamp); } catch (e) { got.push(e.message); }
        }
        return got;
      }`,
      api,
    );
    expect(out).toEqual({ result: [...Array(8).fill("DELIVERED"), "Ring limit reached: at most 8 rings per script."], logs: [] });
    expect(rings).toHaveLength(8);
  });

  it("refuses rings past 8 even when they are placed at once", async () => {
    const { api, rings } = fakeApi();
    const out = await runCode(`async () => (await Promise.allSettled(Array.from({ length: 12 }, (_, i) => seance.ring("@secops", "q" + i)))).map((r) => r.status)`, api);
    expect(out).toEqual({ result: [...Array(8).fill("fulfilled"), ...Array(4).fill("rejected")], logs: [] });
    expect(rings).toHaveLength(8);
  });

  it("caps whoCanIRing and requestLine at 8 between them", async () => {
    const out = await runCode(`async () => (await Promise.allSettled(Array.from({ length: 10 }, () => seance.whoCanIRing()))).filter((r) => r.status === "rejected").length`, fakeApi().api);
    expect(out).toEqual({ result: 2, logs: [] });
  });

  it("ends at the wall-time limit while a call hangs, and aborts it", async () => {
    let aborted = false;
    const hang = fakeApi({
      ring: (_to, _q, signal) =>
        new Promise((_r, reject) => {
          signal.addEventListener("abort", () => {
            aborted = true;
            reject(new SeanceError("ABORTED", "The call was cancelled."));
          });
        }),
    });
    const t = performance.now();
    const out = await runCode(`async () => seance.ring("@secops", "q")`, hang.api, { wallMs: 400 });
    expect(errorOf(out)).toBe("Stopped: the script ran for more than 0.4 s.");
    expect(performance.now() - t).toBeLessThan(2000);
    expect(aborted).toBe(true);
    expect(LIMITS.wallMs).toBe(20_000);
  });

  it("truncates the result at 4 KB", async () => {
    const out = await runCode(`async () => "é".repeat(10000)`, fakeApi().api);
    expect("result" in out && typeof out.result === "string").toBe(true);
    const r = (out as { result: string }).result;
    expect(bytes(r)).toBeLessThanOrEqual(4096);
    expect(r.endsWith(TRUNCATED)).toBe(true);
    expect(r.startsWith('"éé')).toBe(true);
  });

  it("keeps a result under the cap as it is", async () => {
    const out = await runCode(`async () => ({ a: "x".repeat(3000) })`, fakeApi().api);
    expect(out).toEqual({ result: { a: "x".repeat(3000) }, logs: [] });
  });

  it("truncates the logs at 4 KB", async () => {
    const out = await runCode(`async () => { for (let i = 0; i < 1000; i++) console.log("line " + i + " " + "y".repeat(90)); return "done"; }`, fakeApi().api);
    expect("result" in out && out.result).toBe("done");
    const logs = (out as { logs: string[] }).logs;
    expect(bytes(logs.join(""))).toBeLessThanOrEqual(4096);
    expect(logs.at(-1)).toBe(TRUNCATED);
    expect(logs[0]).toBe("line 0 " + "y".repeat(90));
  });

  it("refuses code over 20,000 characters", async () => {
    expect(errorOf(await runCode(`async () => ${"1+".repeat(10_001)}1`, fakeApi().api))).toBe("code can be at most 20000 characters.");
  });
});

describe("Code Mode sandbox: errors carry the message only", () => {
  it("a thrown error", async () => {
    const out = await runCode(`async () => { throw new Error("boom"); }`, fakeApi().api);
    expect(out).toEqual({ error: "boom" });
  });

  it("a thrown string, a syntax error and code that is not a function", async () => {
    expect(await runCode(`async () => { throw "plain"; }`, fakeApi().api)).toEqual({ error: "plain" });
    const syntax = await runCode(`async () => { return ( }`, fakeApi().api);
    expect(errorOf(syntax)).toBeTruthy();
    noHostDetail(syntax);
    expect(await runCode(`42`, fakeApi().api)).toEqual({ error: "code must be an async arrow function, like async () => { ... }." });
  });

  it("a host failure reaches the script as a plain message with no host stack", async () => {
    const boom = new Error("ECONNREFUSED 127.0.0.1:3000 at /projects/sandbox/secret/path.ts");
    const { api } = fakeApi({ ring: async () => Promise.reject(boom) });
    const out = await runCode(`async () => { try { await seance.ring("@secops", "q"); } catch (e) { return [e.message, String(e.stack ?? "")]; } }`, api);
    expect("result" in out).toBe(true);
    const [message, stack] = (out as { result: [string, string] }).result;
    expect(message).toBe("The call failed.");
    // Only the guest's own frame (script.js) can appear, never the host's.
    expect(stack).not.toMatch(/projects|ECONNREFUSED|node_modules|\.ts|file:|wasm/);
    expect(await runCode(`async () => { await seance.ring("@secops", "q"); }`, api)).toEqual({ error: "The call failed." });
  });

  it("an exchange refusal passes its message through", async () => {
    const { api } = fakeApi({ ring: async () => Promise.reject(new SeanceError("NO_TARGET", "NO_TARGET: Tag someone, for example @finops.")) });
    expect(await runCode(`async () => seance.ring("@nobody", "q")`, api)).toEqual({ error: "NO_TARGET: Tag someone, for example @finops." });
  });

  it("an uncaught error carries no stack", async () => {
    const out = await runCode(`async () => { const f = () => null.x; return f(); }`, fakeApi().api);
    expect(errorOf(out)).toMatch(/null/);
    expect(errorOf(out)).not.toMatch(/\n/);
    noHostDetail(out);
  });

  it("a promise that can never settle ends at once", async () => {
    const t = performance.now();
    expect(await runCode(`async () => { await new Promise(() => {}); }`, fakeApi().api)).toEqual({ error: "The script's promise never settled." });
    expect(performance.now() - t).toBeLessThan(1000);
  });
});
