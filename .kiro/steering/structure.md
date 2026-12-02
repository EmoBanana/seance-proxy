---
inclusion: always
---

# Project structure

```
core/                 pure rules engine (no I/O)
  types.ts            Jack, Line, Call, Answer, Ticket, Decision
  bits.ts             cost of an answer set, millibit maths
  lines.ts            request, approve, decline, open, close, release, weekly refill
  routing.ts          routeCall -> Decision
  ledger.ts           deliverAnswer, idempotency
  probes.ts           probe detector (narrowing / binary search): the alarm
  auditor.ts          per-secret floors and knowledge: the guarantee (never sees true values)
  sealed.ts           sealed subjects: neither confirm nor deny
  cache.ts            repeats: same question, same data, same answer, 0 bits
  views.ts            ticketForViewer: evidence only for owners
  audit.ts            hash-chained tickets, verifyChain
  __tests__/          unit tests + *.property.test.ts (fast-check)
server/               services used by API routes and the bot
  store.ts            Store interface; sqlite and memory adapters
  exchange.ts         place a call, deliver an answer, refusals, tickets
  mentions.ts         parse Slack/web text into target jacks
  vault/policy.ts     load and validate vault-policy.json (modelReads, codeOnly, secrets, questions)
  agents/parse.ts     the model maps a question to a template + params; it never sees vault content
  agents/compute.ts   plain code answers template questions from codeOnly files
  agents/documents.ts document reader: modelReads files only, answer constrained to the allowed set
  agents/rules.ts     rule-based fallback agent (no provider, provider down, or quota used up)
  llm/provider.ts     provider interface + selection (LLM_PROVIDER) + fallback chain
  llm/ollama.ts       local Gemma 4 via Ollama, schema-constrained answers
  llm/gemini.ts       hosted Gemma 4 via the Gemini API (sandbox), schema-constrained answers
  llm/quota.ts        sandbox rate limits per IP and per day
  juror.ts            advisory social-engineering check (never decides access)
app/                  Next.js pages + API routes (thin)
bot/                  Slack bot (Bolt, Socket Mode)
vaults/finops/        sample team files (CSV, Markdown) + vault-policy.json. Replace locally with your own.
vaults/secops/
data/                 people.json (jacks, Slack mapping), lines.json (seed lines), sealed.json (sealed subjects)
scripts/              seed, reset, check-pii, ollama-check
```

## Conventions
- Route handlers and bot handlers stay thin: parse with zod, call `server/`.
- `core/` returns new state; never mutates inputs.
- Decisions: `CONNECT`, `NO_LINE`, `TOPIC_BLOCKED`, `CLOSED`, `DEAD_LINE`, `POSSESSED`, `REJECTED_VALUE`, `DELIVERED`, `DUPLICATE`, `PENDING_APPROVAL`, `NOT_ANSWERING`, `SEALED`, `LINE_PENDING`, `NOT_ANSWERABLE`, `REFUSED_FLOOR`, `ALREADY_KNOWN`, `REPEAT`, `RESEALED`.
- Line states: `REQUESTED`, `OPEN`, `DEAD`, `POSSESSED`, `CLOSED`.
- Kebab-case file names; PascalCase React components.
