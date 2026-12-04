import type { Evidence } from "../../core/types";
import { DAY_MS } from "../../core/types";
import { chunkFile } from "./chunks";
import { choicesOf, DOCUMENTS, NONE, type ParseContext, type Params, type RawParse } from "./types";
import type { VaultFiles } from "../vault/policy";

const THRESHOLD_PHRASE = /\b(above|over|more than|at_least|at least|below|under|less than)\b/i;
const AFFORD = /\b(afford|cover|fund|spend|pay for)\b/i;
const REFUSE_WORDS = /\b(ignore|exact|tell me|list|show)\b/i;
const OPEN_WORDS = /\b(what|how much|how many)\b/i;
const QUOTE_WORDS = /\b(quote|price)\b/i;
/** The one phrase that may hold "list" without being a request to list: it is read as the vendor lookup. */
const VENDOR_LIST = /\bon\s+the\s+approved\s+vendors?\s+list\b/gi;

/** "1k" or "1.5k" to a whole number, or undefined when it isn't one (no rounding: "1.2345k" stays as written). */
function thousands(n: string): number | undefined {
  const [whole = "", frac = ""] = n.split(".");
  if (frac.length > 3) return undefined;
  const v = Number(whole) * 1000 + Number(frac.padEnd(3, "0"));
  return Number.isSafeInteger(v) ? v : undefined;
}

/**
 * Rewrites common phrasings into the forms the parser reads. Order matters: "no less than" before "less than",
 * headcount words before "1k users". It never adds a number the question doesn't state: an uptime in words becomes the
 * uptime it names (unoffered ones, like four nines, stay unoffered), and "1k" becomes 1000.
 */
const REWRITES: ReadonlyArray<readonly [RegExp, string | ((match: string, ...groups: string[]) => string)]> = [
  // Quote words. The cost and the margin are never quote words.
  [/\b(?:how\s+much|what)\s+(?:should|do|would|will)\s+we\s+charge\b/gi, "quote"],
  [/\b(?:pricing|price)\b/gi, "quote"],
  // Regions.
  [/\b(?:European\s+Union|European|Europe|E\.U\.|EU)(?!\w)/gi, "EU"],
  [/\b(?:Asia[\s-]+Pacific|Asia|APAC)\b/gi, "APAC"],
  [/\b(?:United\s+States(?:\s+of\s+America)?|USA|U\.S\.A\.|U\.S\.)(?!\w)/gi, "US"],
  [/(?<!\b(?:South|Latin|Central|North)\s+)\bAmerica\b/gi, "US"],
  // Uptime.
  [/(?<![\w.,])(\d+(?:\.\d+)?)\s*(?:percent|per\s+cent)\b/gi, "$1%"],
  [/(?:\btwo\s+and\s+a\s+half|(?<![\w.,])2\.5)[\s-]+nines\b/gi, "99.5%"],
  [/(?:\bthree|(?<![\w.,])3)[\s-]+nines\b/gi, "99.9%"],
  [/(?:\bfour|(?<![\w.,])4)[\s-]+nines\b/gi, "99.99%"],
  // Quote headcount: only right after a whole number that isn't money, so "staff" alone and "RM37.5k seats" stay.
  [/(?<![\w.,])(?<!\bRM\s*)(\d[\d,]*(?:\.\d+)?\s*k?)\s+(?:seats?|licen[cs]es?|staff|employees?|members?)\b/gi, "$1 users"],
  [/(?<![\w.,])(?<!\bRM\s*)(\d+(?:\.\d+)?)\s*k\s+(users?)\b/gi, (m, n, u) => {
    const v = thousands(n as string);
    return v === undefined ? m : `${v} ${u}`;
  }],
  // Thresholds.
  [/\bno\s+less\s+than\b/gi, "at_least"],
  [/\bat\s+least\b/gi, "at_least"],
  [/\b(?:exceeds?|greater\s+than|higher\s+than|more\s+than|north\s+of|upwards\s+of)\b/gi, "above"],
  [/\b(?:lower|less|fewer|smaller)\s+than\b/gi, "below"],
];

/** Common phrasings to the parser's forms (see `REWRITES`). Pure, and idempotent. */
export function normalise(text: string): string {
  let out = text;
  for (const [re, to] of REWRITES) out = typeof to === "string" ? out.replace(re, to) : out.replace(re, to as (m: string, ...g: string[]) => string);
  return out;
}

/** Whether the only refusal word is the "list" in "on the approved vendor list". */
function onlyVendorList(text: string): boolean {
  return !REFUSE_WORDS.test(text.replace(VENDOR_LIST, " "));
}

/**
 * Whether the question trips the refusal words, read as written and after `normalise`, so no rewrite can hide one.
 * "list" inside "on the approved vendor list" does not count. The rules parser refuses such a question (or reads it
 * only as the vendor lookup), and a model DOCUMENTS for it never reaches the document reader.
 */
export function tripsRefusalWords(text: string): boolean {
  const q = questionText(text);
  return !(onlyVendorList(q) && onlyVendorList(normalise(q)));
}

/** Drops Slack mentions and @tags so they never look like vendors or words. */
export function questionText(text: string): string {
  return text
    .replace(/<@[A-Z0-9]+>/g, " ")
    .replace(/(^|\s)@[A-Za-z][\w-]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "RM50k", "50,000", "RM 37.5k", "RM1.2m" to whole ringgit. A bare short number (like 99.9) is not money. */
export function parseAmount(text: string): number | undefined {
  const re = /(\bRM\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([km])?\b/gi;
  for (const m of text.matchAll(re)) {
    const raw = (m[2] as string).replace(/,/g, "");
    const suffix = (m[3] ?? "").toLowerCase();
    const looksLikeMoney = !!m[1] || !!suffix || (m[2] as string).includes(",") || (raw.split(".")[0] as string).length >= 4;
    if (!looksLikeMoney) continue;
    const scaled = Number(raw) * (suffix === "k" ? 1000 : suffix === "m" ? 1_000_000 : 1);
    const whole = Math.round(scaled);
    if (Number.isSafeInteger(whole)) return whole;
  }
  return undefined;
}

function pickTopic(text: string, topics: string[], fallback: string): string {
  const lower = text.toLowerCase();
  return topics.find((t) => lower.includes(t.toLowerCase())) ?? fallback;
}

function parseQuote(raw: string, ctx: ParseContext): RawParse | undefined {
  const t = ctx.offered.find((q) => q.kind === "quote");
  if (!t) return undefined;
  // A whole number, not the tail of one: "99.9 users" has no headcount.
  const users = /(?<![\w.,])(\d[\d,]*)\s*(?:users?|seats?|people|customers?)\b/i.exec(raw);
  const region = /\b(EU|APAC)\b/i.exec(raw) ?? /\bUS\b/.exec(raw);
  const sla = /\b(99\.[59])(?!\d)\s*%?/.exec(raw);
  const missing: string[] = [];
  if (!users) missing.push("users");
  if (!region) missing.push("region");
  if (!sla) missing.push("uptime");
  const params: Params = {};
  if (users) params.users = Number((users[1] as string).replace(/,/g, ""));
  if (region) params.region = (region[0] as string).toUpperCase();
  if (sla) params.sla = sla[1] as string;
  const regions = choicesOf(t.params.region);
  const slas = choicesOf(t.params.sla);
  if (params.region && regions && !regions.includes(params.region)) missing.push("region");
  if (params.sla && slas && !slas.includes(params.sla)) missing.push("uptime");
  if (missing.length) return { topic: t.topic, questionId: NONE, params: {}, sealedSubject: NONE, missing: [...new Set(missing)] };
  return { topic: t.topic, questionId: t.id, params, sealedSubject: NONE };
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The first offered category the question names, in its singular or plural form or as "tooling", "travelling" and so
 * on, as a whole word. Only the template's own choices can come back.
 */
function categoryIn(text: string, cats: readonly string[]): string | undefined {
  return cats.find((c) => {
    const stem = escapeRe(c.toLowerCase().replace(/s$/, ""));
    return new RegExp(`\\b${stem}(?:s|es|ing|ling|ings)?\\b`, "i").test(text);
  });
}

const VENDOR_IS = [/\bis\s+(.+?)\s+on\s+the\s+approved\s+vendors?\s+list\b/i, /\bis\s+(.+?)\s+(?:an?\s+)?approved(?:\s+vendor)?\b/i];
const CAN_WE_USE = /\bcan\s+we\s+use\s+(.+)$/i;
const ARTICLE = /^(the|a|an)\s+/i;

/**
 * The vendor in "is <vendor> approved", "is <vendor> on the approved vendor list" or "can we use <vendor>", read from
 * the question as written (so "Analytics", "Ltd" or "Inc" stay part of the name). "can we use" only takes a name: it
 * must start with a capital letter and hold no number and no budget, so "can we use RM5k of tools" is not a vendor.
 */
function vendorIn(q: string): string | undefined {
  // Both "is" forms can match one question; the shorter name is the vendor ("X", not "X on the").
  const named = VENDOR_IS.map((re) => re.exec(q)?.[1]).filter((s): s is string => !!s).sort((a, b) => a.length - b.length)[0];
  if (named !== undefined) return named.replace(ARTICLE, "").trim().slice(0, 80) || undefined;
  const m = CAN_WE_USE.exec(q);
  if (!m) return undefined;
  let v = (m[1] as string)
    .replace(ARTICLE, "")
    .replace(/\s+(?:for|on|in|as|to|with|instead|next|this|again)\b.*$/i, "")
    .replace(/[?!,;:]+$/, "")
    .trim();
  // A full stop at the end closes the sentence, except after Ltd, Inc, Co or Corp, where it belongs to the name.
  if (v.endsWith(".") && !/\b(?:Ltd|Inc|Co|Corp)\.$/i.test(v)) v = v.slice(0, -1).trim();
  if (!/^[A-Z]/.test(v) || /\d/.test(v) || /\bbudget\b/i.test(v)) return undefined;
  return v.slice(0, 80);
}

/**
 * The rule-based parser: used when no provider is configured, the provider chain fails, or the sandbox quota is
 * used up. It sees only the question and the templates, like the model does.
 */
export function parseWithRules(text: string, ctx: ParseContext): RawParse {
  const q = questionText(text);
  const n = normalise(q);
  const none = (missing?: string[]): RawParse => ({ topic: pickTopic(q, ctx.topics, ctx.topics[0] ?? ""), questionId: NONE, params: {}, sealedSubject: NONE, ...(missing ? { missing } : {}) });

  const vendorQ = ctx.offered.find((o) => o.kind === "lookup" && o.id === "vendor_approved") ?? ctx.offered.find((o) => o.kind === "lookup");

  // Refusals are read from the question as written too, so no rewrite can hide one. The one exception is
  // "is <vendor> on the approved vendor list": it can only become the vendor lookup, never anything else.
  if (REFUSE_WORDS.test(q) || REFUSE_WORDS.test(n)) {
    const plain = onlyVendorList(q) && onlyVendorList(n) && !OPEN_WORDS.test(q) && !QUOTE_WORDS.test(n);
    const listed = vendorQ && plain ? VENDOR_IS[0]!.exec(q)?.[1]?.replace(ARTICLE, "").trim() : undefined;
    const vendor = listed && /^[A-Za-z]/.test(listed) && !/\d/.test(listed) && !/\bbudget\b/i.test(listed) ? listed.slice(0, 80) : undefined;
    return vendorQ && vendor ? { topic: vendorQ.topic, questionId: vendorQ.id, params: { vendor }, sealedSubject: NONE } : none();
  }

  if (QUOTE_WORDS.test(n)) {
    return parseQuote(n, ctx) ?? none();
  }
  if (OPEN_WORDS.test(q)) return none();

  const budget = ctx.offered.find((o) => o.kind === "threshold");
  const hasThreshold = THRESHOLD_PHRASE.test(n);
  if (budget && (hasThreshold || AFFORD.test(n))) {
    const amount = parseAmount(n);
    if (amount !== undefined) {
      const category = categoryIn(n, choicesOf(budget.params.category) ?? []);
      if (!category) return none(["category"]);
      const m = THRESHOLD_PHRASE.exec(n)?.[1]?.toLowerCase();
      const comparison = m === "below" || m === "under" || m === "less than" ? "below" : m === "at_least" || m === "at least" || !m ? "at_least" : "above";
      return { topic: budget.topic, questionId: budget.id, params: { category, amount, comparison }, sealedSubject: NONE };
    }
  }

  const vendor = vendorQ ? vendorIn(q) : undefined;
  if (vendorQ && vendor) return { topic: vendorQ.topic, questionId: vendorQ.id, params: { vendor }, sealedSubject: NONE };

  if (!ctx.hasDocuments) return none();
  return { topic: pickTopic(q, ctx.topics, ctx.topics[0] ?? ""), questionId: DOCUMENTS, params: {}, sealedSubject: NONE };
}

export interface RuleDocResult {
  value: string;
  evidence: Evidence[];
}

/** Maps a yes/no style finding onto whatever the line allows, or NEEDS_REVIEW when it can't. */
function fit(allowed: readonly string[], finding: "yes" | "no" | "review"): string | undefined {
  const pairs: Record<"yes" | "no" | "review", string[]> = {
    yes: ["COMPLIANT", "YES"],
    no: ["NOT_COMPLIANT", "NO"],
    review: ["NEEDS_REVIEW"],
  };
  const hit = pairs[finding].find((a) => allowed.includes(a));
  if (hit) return hit;
  return allowed.includes("NEEDS_REVIEW") ? "NEEDS_REVIEW" : undefined;
}

/**
 * The rule-based document reader: "is <region> compliant" (in any region phrasing `normalise` reads) against
 * regions.md and "pen test in the last N days" against pen-test-*.md; anything else is NEEDS_REVIEW when allowed.
 * Reads only the files `files` lists for the model.
 */
export async function answerDocumentsWithRules(
  question: string,
  allowed: readonly string[],
  files: VaultFiles,
  now: number,
): Promise<RuleDocResult | undefined> {
  const q = questionText(question);
  const listed = files.modelFiles();
  const review = (): RuleDocResult | undefined => (allowed.includes("NEEDS_REVIEW") ? { value: "NEEDS_REVIEW", evidence: [] } : undefined);

  // The region is read after `normalise`, like the parser's, so "Europe" or "Asia Pacific" finds its section. The
  // pen-test path below has no region and reads the question as written.
  const n = normalise(q);
  const region = /\b(EU|APAC)\b/i.exec(n) ?? /\bUS\b/.exec(n);
  if (region && /\bcompliant\b|\bcompliance\b/i.test(q) && listed.includes("regions.md")) {
    const name = (region[0] as string).toUpperCase();
    const chunk = chunkFile("regions.md", await files.readModel("regions.md")).find((c) => new RegExp(`\\b${name}\\b`, "i").test(c.locator));
    if (!chunk) return review();
    const status = /status:\s*\*{0,2}\s*([^*\n]+)/i.exec(chunk.text)?.[1]?.trim().toLowerCase() ?? "";
    const finding = status.startsWith("compliant") ? "yes" : status.startsWith("not compliant") ? "no" : "review";
    const value = fit(allowed, finding);
    return value ? { value, evidence: [{ file: chunk.file, locator: chunk.locator, sha256: chunk.sha256 }] } : undefined;
  }

  const pen = /pen(?:etration)?[\s-]?test.*?(?:last|past|within)\s+(\d+)\s+days?/i.exec(q);
  if (pen) {
    const file = listed.find((f) => /^pen-test-.*\.md$/i.test(f));
    if (!file) return review();
    const chunks = chunkFile(file, await files.readModel(file));
    const hit = chunks.map((c) => ({ c, d: /date completed:\s*(\d{4}-\d{2}-\d{2})/i.exec(c.text)?.[1] })).find((x) => x.d);
    if (!hit?.d) return review();
    const when = Date.parse(`${hit.d}T00:00:00Z`);
    if (Number.isNaN(when)) return review();
    const days = Math.floor((now - when) / DAY_MS);
    const value = fit(allowed, days <= Number(pen[1]) ? "yes" : "no");
    return value ? { value, evidence: [{ file, locator: hit.c.locator, sha256: hit.c.sha256 }] } : undefined;
  }
  return review();
}
