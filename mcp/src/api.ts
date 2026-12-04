// One description of the `seance` API. The TypeScript declarations in the `seance_code` tool description, and the tool
// descriptions in tools mode, are generated from it, so the model reads exactly what the sandbox and the client do.

export interface FieldDoc {
  name: string;
  type: string;
  doc: string;
  optional?: boolean;
}

export interface TypeDoc {
  name: string;
  doc: string;
  fields: FieldDoc[];
}

export interface FunctionDoc {
  name: "whoCanIRing" | "ring" | "requestLine";
  tool: "who_can_i_ring" | "ring" | "request_line";
  doc: string;
  params: FieldDoc[];
  returns: string;
}

export const LIMITS = {
  memoryBytes: 32 * 1024 * 1024,
  cpuMs: 5_000,
  wallMs: 20_000,
  maxRings: 8,
  /** whoCanIRing and requestLine together. */
  maxOtherCalls: 8,
  maxOutputBytes: 4 * 1024,
  maxCodeChars: 20_000,
} as const;

export type Limits = { -readonly [K in keyof typeof LIMITS]: number };

export const TYPES: TypeDoc[] = [
  {
    name: "Agent",
    doc: "A line you hold to an agent, and what that agent can answer.",
    fields: [
      { name: "agent", type: "string", doc: 'The agent\'s jack, for example "@secops". Pass it to `ring` as `to`.' },
      { name: "status", type: '"OPEN" | "REQUESTED" | "DEAD" | "POSSESSED" | "CLOSED"', doc: "Only an OPEN line can be rung. REQUESTED waits for the owner; DEAD is out of bits until next week; POSSESSED is quarantined." },
      { name: "replies", type: "string[]", doc: 'The only answers this line can ever carry, for example ["COMPLIANT", "NOT_COMPLIANT", "NEEDS_REVIEW"].' },
      { name: "bitsLeft", type: "string | null", doc: 'Bits left this week, for example "10.41". Each answer costs log2(number of replies) bits.' },
      { name: "questions", type: "Array<{ topic: string; says: string }>", doc: "Question templates the agent answers in code (tables). Empty for agents that read documents; ask those in plain words." },
    ],
  },
  {
    name: "Ring",
    doc: "The outcome of one call. This is everything a call returns.",
    fields: [
      { name: "stamp", type: "string", doc: 'The decision: "DELIVERED", "REPEAT" or "ALREADY_KNOWN" carry an answer; refusals include "NO_LINE", "LINE_PENDING", "NOT_ANSWERABLE", "REFUSED_FLOOR", "TOPIC_BLOCKED", "DEAD_LINE", "POSSESSED" and "SEALED" (can neither confirm nor deny); "PENDING_APPROVAL" waits for the owner.' },
      { name: "answer", type: "string | null", doc: 'One of the line\'s replies, for example "COMPLIANT" or "QUOTE_RM12K", or null when nothing crossed.' },
      { name: "bitsLeft", type: "string | null", doc: "Bits left on the line after this call." },
      { name: "route", type: "string", optional: true, doc: "On refusals that offer one: the access-request link with the question filled in, or the page to request a line." },
    ],
  },
  {
    name: "LineRequest",
    doc: "The outcome of a line request.",
    fields: [{ name: "status", type: "string", doc: '"REQUESTED" when the owner has it; otherwise why not, for example "LINE_EXISTS".' }],
  },
];

export const FUNCTIONS: FunctionDoc[] = [
  {
    name: "whoCanIRing",
    tool: "who_can_i_ring",
    doc: "Lists the lines you hold, with each agent's allowed replies, bits left and question templates.",
    params: [],
    returns: "Promise<Agent[]>",
  },
  {
    name: "ring",
    tool: "ring",
    doc: "Rings one agent with one question. This is a real call: it spends bits, honours floors and sealed subjects, and is sealed in the Ledger. Ask for a decision (yes/no, compliant, a quote band), never for raw figures.",
    params: [
      { name: "to", type: "string", doc: 'The agent\'s jack, for example "@secops", "@devops", "@finops" or "@wenn".' },
      { name: "question", type: "string", doc: "The question in plain words, at most 1900 characters. It cannot tag anyone else." },
    ],
    returns: "Promise<Ring>",
  },
  {
    name: "requestLine",
    tool: "request_line",
    doc: "Asks an agent's owner for a line (yes/no replies, 4 bits a week, the agent's own topics). The owner decides and can tighten it. Use it when a ring is refused with NO_LINE.",
    params: [
      { name: "to", type: "string", doc: "The agent's jack." },
      { name: "reason", type: "string", doc: "Why you need the line, at most 200 characters. The owner reads it." },
    ],
    returns: "Promise<LineRequest>",
  },
];

export const EXAMPLE = `async () => {
  const eu = await seance.ring("@secops", "is our EU environment compliant?");
  const quote = await seance.ring("@devops", "what should we quote for 500 users in the EU at 99.9% uptime?");
  return { verdict: eu.answer === "COMPLIANT" ? "GO" : "NO-GO", quote: quote.answer };
}`;

const comment = (doc: string, indent: string): string => `${indent}/** ${doc.replace(/\*\//g, "*\\/")} */`;
const sig = (f: FunctionDoc): string => `${f.name}(${f.params.map((p) => `${p.name}: ${p.type}`).join(", ")}): ${f.returns};`;

/** The `seance` API as TypeScript declarations with doc comments. */
export function declarations(): string {
  const out: string[] = [];
  for (const t of TYPES) {
    out.push(comment(t.doc, ""), `interface ${t.name} {`);
    for (const f of t.fields) out.push(comment(f.doc, "  "), `  ${f.name}${f.optional ? "?" : ""}: ${f.type};`);
    out.push("}", "");
  }
  out.push("/** The switchboard. The only way out of the sandbox. */", "declare const seance: {");
  for (const f of FUNCTIONS) {
    const params = f.params.map((p) => ` * @param ${p.name} ${p.doc}`);
    out.push("  /**", `   * ${f.doc}`, ...params.map((p) => `  ${p}`), "   */", `  ${sig(f)}`);
  }
  out.push("};", "", "/** Captured and returned beside the result (4 KB at most). */", "declare const console: { log(...args: unknown[]): void };");
  return out.join("\n");
}

const kb = (b: number) => `${b / 1024} KB`;

/** The description of the one Code Mode tool. */
export function codeToolDescription(): string {
  return [
    "Run a short JavaScript async arrow function against the Séance Proxy switchboard. Use it to ask one or more agents and combine their answers in code; only what the function returns comes back to you, so the individual answers stay in the sandbox.",
    "",
    "`code` must be an async arrow function, `async () => { ... }`. Its return value must be JSON-serialisable.",
    "",
    "Available in the sandbox (nothing else: no fetch, timers, require, import or process):",
    "```ts",
    declarations(),
    "```",
    "",
    `Limits per run: ${LIMITS.maxRings} rings, ${LIMITS.memoryBytes / 1024 / 1024} MB of memory, ${LIMITS.cpuMs / 1000} s of interpreter time, ${LIMITS.wallMs / 1000} s in total including calls; the result and the logs are each cut at ${kb(LIMITS.maxOutputBytes)}.`,
    "Returns JSON: { result, logs } or { error }.",
    "",
    "Example: is the EU deal a GO, and what do we quote?",
    "```js",
    EXAMPLE,
    "```",
  ].join("\n");
}

/** Tools-mode description for one function: its doc and its parameters. */
export function toolDescription(name: FunctionDoc["tool"]): string {
  const f = FUNCTIONS.find((x) => x.tool === name);
  if (!f) throw new Error(`unknown tool ${name}`);
  const ret = TYPES.find((t) => f.returns.includes(`<${t.name}`));
  const fields = ret ? ` Returns ${f.returns.includes("[]") ? "a list of " : ""}{ ${ret.fields.map((x) => x.name + (x.optional ? "?" : "")).join(", ")} }.` : "";
  return `${f.doc}${fields}`;
}

export function paramDoc(tool: FunctionDoc["tool"], param: string): string {
  return FUNCTIONS.find((x) => x.tool === tool)?.params.find((p) => p.name === param)?.doc ?? "";
}
