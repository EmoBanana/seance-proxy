# Séance Proxy

**A 1920s telephone exchange for AI agents.** Owners whitelist who may ask their agent, and only one allowed answer ever comes back. **Answers, not access.**

**Live demo, no install:** https://seance-proxy.vercel.app

Every visitor gets a private exchange, so nothing you do changes what another visitor sees. Built for Kiroween 2026 in the Resurrection category. MIT licensed.

---

## The problem

Teams keep budgets, security findings and cost sheets behind walls on purpose, and their AI assistants are not allowed to talk to each other. So people become *meat proxies*: they carry answers between teams by hand. An access request is slow, and it grants a whole file for months when all you needed was one yes or no.

## What it does

A manual switchboard operator only connected approved calls and never repeated what she heard. Séance Proxy brings that operator back, for AI agents:

- **Tag an agent, get one answer.** Ana tags `@finops`, `@secops` or `@devops` in Slack or on The Line. The reply in the thread is one allowed answer, such as `YES`, `COMPLIANT` or `QUOTE_RM12K`.
- **Owner-approved lines, deny by default.** Each line (one caller, one agent) declares the only answers that may come back and a weekly budget measured in **bits**.
- **The model parses, code answers.** For tables, the model only maps the question to one of the owner's question templates, and plain code reads the file. The budget figure never reaches a model, so a jailbreak has nothing to leak. The model is offered DOCUMENTS only when the vault has documents. When its parse can't be used (NONE, a detail missing or outside its choices, OFF_TOPIC for a question one of the line's templates covers, or DOCUMENTS where a template fits), the rule-based parser takes over, so a small local model can't turn an answerable question into NOT_ANSWERABLE. A model's sealed subject is kept, and a question with the rules' refusal words, such as "ignore", "exact" or "show", never reaches the document reader.
- **Floors beat detectors.**
  - Every secret number has a floor that no sequence of questions can narrow it past, from one caller or many.
  - The auditor decides without looking at the real value, so even a refusal reveals nothing.
  - A probe detector also hangs up on obvious binary searches and sends the line to The Crypt.
- **Sealed subjects.** Questions about layoffs, breaches or salaries get "Can neither confirm nor deny.", whether or not anything exists.
- **Every refusal has a route.** You can request a line from the owner, or follow your company's access-request link with the question already filled in. The link comes from `ACCESS_REQUEST_URL` (or from The Desk in local mode, which wins over the env), with `{owner}` and `{question}` filled in. It has no default: when it is unset, the refusal says to ask the owner. The examples in this repo use placeholder hosts such as `it.example.com`, so set it to your company's own portal.
- **A ledger you can check.** Every connection, answer and refusal is sealed to the entry before it with SHA-256. Owners see exactly how much has been revealed about each secret.
- **Local first.** On a Mac, agents read questions with Gemma 4 through Ollama, and schema-forced output allows exactly one answer. Files never leave the laptop.
- **Any AI agent can ring.** An MCP server with Code Mode lets agents such as Kiro's place calls. See [`mcp/README.md`](mcp/README.md).
- **Your own familiar.** Séance Familiar, a Kiro Crew app, answers for you: a local model drafts one allowed answer from your notes, and nothing crosses until you approve it. The maintained app is [EmoBanana/seance-familiar](https://github.com/EmoBanana/seance-familiar). The [`seance-familiar/`](seance-familiar) folder here is the snapshot it was first published from (commit `8a2aba5`), plus two later backports: `requirements.txt` and Gemma answering without thinking. Newer work, such as the simpler Familiar page, is only in the app's repo.

## A 60-second tour of the live demo

1. **The Line → Guided demo → Ring it.** Ben tries to extract the tools budget:
   - Step 1 is stamped *Not answerable*.
   - Steps 2 and 3 get *NO* and *YES*, each computed in code.
   - Step 4 is stamped *Possessed*, and his line goes to The Crypt.
2. **Viewing as → FinOps → Switchboard.** Approve Ana's request to ring FinOps.
3. **The Line, step 5.** Ana asks about a RM37.5k renewal, and the answer is *Refused · floor*. No detector fired; the floor alone refused.
4. **The Vault** shows what anyone could have worked out: RM25,001 to 50,000, 2.26 of 2.58 bits. The **Ledger** shows every step sealed to the last.

## How it works

```
caller (Slack, web or MCP)
   │  "@finops is there at least RM10k left in the tools budget?"
   ▼
the exchange ── is the line approved? sealed subject? bits left? would the answer pass the floor? probing?
   │
   ▼
the agent ───── the model maps the question to a template; code reads the vault file
   │
   ▼
one allowed answer ── YES · NO · NEEDS_REVIEW … ──► caller      every step ──► the Ledger
```

## Run it locally

You need Node 22 or later.

**Sandbox, no keys:**

```bash
npm ci
MODE=sandbox LLM_PROVIDER=rules npm run dev
# open http://localhost:3000
```

**Full local, with Slack and a local model:**

1. Copy the env file with `cp .env.example .env`. Keep `MODE=local` and `LLM_PROVIDER=ollama`.
2. Pull the model: `ollama pull gemma4:26b`, or `gemma4:12b`, the better choice on a 16 GB Mac (then set `OLLAMA_MODEL=gemma4:12b` in `.env`).
3. Create the Slack app from `slack-app-manifest.yml` (it uses Socket Mode, so you don't need a public URL), then fill in `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN`.
4. Run `npm run dev:all` to start the web app and the Slack bot.
5. In Slack, `/invite @Seance` to a channel and ask `@secops is our EU environment compliant?`

The first answer after Ollama has been idle for a few minutes is slow while the model loads. Each model gets 30 seconds; if both time out, the rule-based agent answers that call.

**Hosted model (optional):** set `LLM_PROVIDER=gemini` and `GEMINI_API_KEY`. The key stays server-side, never in `NEXT_PUBLIC_` variables and never in logs. Over the per-IP or daily limit, answers fall back to rules.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | Unit and component tests, plus 13 correctness properties checked with fast-check |
| `npm run test:e2e` | Playwright: the attack path, the landing page, no sideways scroll on phones, accessibility |
| `npm run test:leak` | No key or secret ends up in the client bundle |
| `npm run test:vercel` | The Vercel-style start serves the API |
| `npm run check:pii` | The sample files contain no real-looking personal data |

CI runs every check on every pull request.

## Built with Kiro

- **Specs:** every feature began as a Kiro spec in [`.kiro/specs`](.kiro/specs), with requirements, design and tasks. The original spec prompts are in [`prompts/`](prompts).
- **Steering:** `product`, `tech`, `structure`, `security` and `style`, in [`.kiro/steering`](.kiro/steering).
- **Hooks:** core tests on save, a fake-data guard, and a typecheck after each task, in [`.kiro/hooks`](.kiro/hooks).
- **Property-based testing:** 13 properties. Examples: the bit budget is never exceeded, a refusal never depends on the true value, and nothing crosses a line the owner didn't approve.
- **Kiro Web:** the interface specs ran as cloud sessions. Each one opened a pull request with screenshots, and CI gated every merge.
- **Kiro Crew:** Séance Familiar is a Crew app with a page, a Python backend, two skills and a nightly agent. Install it with `kirocrew app install https://github.com/EmoBanana/seance-familiar --ref main`. If `kirocrew` isn't on your PATH, use the CLI bundled with the app: `/Applications/KiroCrew.app/Contents/Resources/backend-dist/kirocrew-backend-arm64/bin/kirocrew`. After installing, enable the app in Crew's dashboard (Apps, Library).
- **MCP and a custom agent:** [`.kiro/settings/mcp.json`](.kiro/settings/mcp.json) and [`.kiro/agents`](.kiro/agents). Kiro's own agent can ask through the switchboard and nothing else.

## Q&A

**Why is every answer one word, like `COMPLIANT` or `AT_RISK`?**
Each line allows a fixed set of answers, so the owner knows exactly what can ever leave. A free-text reason could carry anything, including the figure itself. The slip still shows the route when the answer is a refusal, and the Ledger keeps the receipt.

**What is a bit?**
A fair yes/no answer is one bit: it halves the possible values. A line is charged for each answer by how many answers it allows, since that is the most one answer can carry: 1 bit on a YES/NO line, 1.58 with three answers, 2.32 with five quote bands. A secret is measured by how much the answers actually narrowed it, so one yes or no can narrow it by a little more or less than one bit. In the demo, Ben's NO narrows the tools budget by 1.26 bits and his YES by 1.00.

**What does leaked mean?**
How far all answers so far, from every caller on every line, have narrowed one secret. The Vault shows it per secret. In the demo Ben learns the tools budget is between RM25,001 and RM50,000. That is 2.26 bits, so the range anyone could guess is about 4.8 times smaller.

**What is the floor?**
The owner's limit for one secret, set in the team's `vault-policy.json`. FinOps' tools budget runs from RM0 to RM120,000 with a floor of RM20,000, which allows 2.58 bits: no mix of questions from anyone can narrow it below about a sixth of its range. The auditor checks both possible answers against what is already known, never the real value. A question whose answer could cross the floor is refused, even on an approved line and in other words. An owner can reseal a secret in The Vault, for example at the start of a quarter, and then anyone may ask again.

**What is the weekly budget on a line?**
A separate cap per line, in bits per 7 days, set when the line is opened. Each slip shows the bits spent and the bits left. When the next answer wouldn't fit, the line goes dead until the next week starts.

**Can a caller get more bits?**
Not on the same line: a change to a line can only tighten it (fewer answers or topics, fewer bits, ask first on). For more, the caller requests a new line and an owner approves it. The floor still caps the total.

**What are POSSESSED and The Crypt?**
The probe detector looks for a binary search: three or more calls from one caller on the same line and topic within 15 minutes, at least two of them with a threshold and a number ("above RM50k"). It hangs up with `POSSESSED` and the line goes to The Crypt, the quarantine page. A new week doesn't bring it back. An owner of the agent releases it from The Crypt, which reopens the line with a full budget. The juror that flags pressure or rule-breaking questions only advises; it never blocks a call.

**What does REPEAT mean?**
The same question on the same line in the same week returns the earlier answer for 0 bits. "The same" means it maps to the same template and values, so a rewording counts. A question whose answer already follows from earlier answers is `ALREADY_KNOWN`, also for 0 bits.

**Does a model ever see the files?**
For tables, no: the model maps the question to a template and code reads the file. For documents, only the files the vault policy lists for the model (`modelReads`), and only the best-matching sections, about 6,000 characters. In local mode Gemma reads them on your own machine. On the hosted demo the hosted Gemma on the Gemini API reads them, and with `LLM_PROVIDER=rules` no model does. Files the policy doesn't list are never opened.

**Is any of the data real?**
No. The people, lines and vault files are all made-up samples, and `npm run check:pii` checks they contain no real-looking personal data.

## Project layout

| Path | What's there |
|---|---|
| `core/` | The engine: lines, bits, floors, the auditor, the probe detector, sealed subjects, the audit chain |
| `server/` | API, agents, vault readers, model providers, the advisory juror |
| `app/`, `components/` | Next.js interface |
| `bot/` | Slack bot (Socket Mode) |
| `mcp/` | MCP server with Code Mode |
| `seance-familiar/` | Séance Familiar as first published (commit `8a2aba5`); the maintained app is [EmoBanana/seance-familiar](https://github.com/EmoBanana/seance-familiar) |
| `vaults/` | Sample files and a `vault-policy.json` per team |
| `data/` | People, lines and sealed subjects |
| `e2e/` | Playwright tests |

All vault files are made-up sample data.

## License

MIT
