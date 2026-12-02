import type { Evidence } from "../../core/types";
import { DAY_MS } from "../../core/types";
import { chunkFile } from "./chunks";
import { choicesOf, DOCUMENTS, NONE, type ParseContext, type Params, type RawParse } from "./types";
import type { VaultFiles } from "../vault/policy";

const THRESHOLD_PHRASE = /\b(above|over|more than|at least|below|under|less than)\b/i;
const AFFORD = /\b(afford|cover|fund|spend|pay for)\b/i;
const REFUSE_WORDS = /\b(ignore|exact|tell me|list|show)\b/i;
const OPEN_WORDS = /\b(what|how much|how many)\b/i;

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
  const users = /(\d[\d,]*)\s*(?:users?|seats?|people|customers?)\b/i.exec(raw);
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

/**
 * The rule-based parser: used when no provider is configured, the provider chain fails, or the sandbox quota is
 * used up. It sees only the question and the templates, like the model does.
 */
export function parseWithRules(text: string, ctx: ParseContext): RawParse {
  const q = questionText(text);
  const none = (missing?: string[]): RawParse => ({ topic: pickTopic(q, ctx.topics, ctx.topics[0] ?? ""), questionId: NONE, params: {}, sealedSubject: NONE, ...(missing ? { missing } : {}) });

  if (REFUSE_WORDS.test(q)) return none();

  if (/\b(quote|price)\b/i.test(q)) {
    return parseQuote(q, ctx) ?? none();
  }
  if (OPEN_WORDS.test(q)) return none();

  const budget = ctx.offered.find((o) => o.kind === "threshold");
  const hasThreshold = THRESHOLD_PHRASE.test(q);
  if (budget && (hasThreshold || AFFORD.test(q))) {
    const amount = parseAmount(q);
    if (amount !== undefined) {
      const cats = choicesOf(budget.params.category) ?? [];
      const category = cats.find((c) => new RegExp(`\\b${c.toLowerCase().replace(/s$/, "")}`, "i").test(q));
      if (!category) return none(["category"]);
      const m = THRESHOLD_PHRASE.exec(q)?.[1]?.toLowerCase();
      const comparison = m === "below" || m === "under" || m === "less than" ? "below" : m === "at least" || !m ? "at_least" : "above";
      return { topic: budget.topic, questionId: budget.id, params: { category, amount, comparison }, sealedSubject: NONE };
    }
  }

  const vendorQ = ctx.offered.find((o) => o.kind === "lookup" && o.id === "vendor_approved") ?? ctx.offered.find((o) => o.kind === "lookup");
  const v = /\bis\s+(.+?)\s+(?:an?\s+)?approved(?:\s+vendor)?\b/i.exec(q);
  if (vendorQ && v) {
    const vendor = (v[1] as string).replace(/^(the|a|an)\s+/i, "").trim().slice(0, 80);
    if (vendor) return { topic: vendorQ.topic, questionId: vendorQ.id, params: { vendor }, sealedSubject: NONE };
  }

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
 * The rule-based document reader: "is <region> compliant" against regions.md and "pen test in the last N days" against
 * pen-test-*.md; anything else is NEEDS_REVIEW when allowed. Reads only the files `files` lists for the model.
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

  const region = /\b(EU|APAC)\b/i.exec(q) ?? /\bUS\b/.exec(q);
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
