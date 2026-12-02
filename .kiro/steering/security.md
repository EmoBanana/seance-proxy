---
inclusion: always
---

# Security rules (non-negotiable)

## Disclosure model: answers, not access
Walls protect **data**, but people usually need a **decision**. Séance Proxy never removes a wall: the data owner decides what may cross, at what resolution, and code enforces it.

| Rung | Example | How it crosses |
|---|---|---|
| Decision | `COMPLIANT`, `YES` | a line the owner approved |
| Band | `AT_RISK`, "RM25k–50k" | a line the owner approved |
| Rounded number | "about RM40k" | the owner approves each answer (ask-first) |
| Exact value, record, file | RM37,400, the ledger | never through Séance: a proper access request |

What the wall protects decides the treatment:
- **Raw data** (least privilege, personal data, breach risk) → lines with allowed answers, bit budgets and floors.
- **The fact itself** (layoffs, a breach, one person's salary, an investigation) → sealed: neither confirm nor deny.
- **A decision someone must own** (requester ≠ approver) → ask-first.

"Dead men tell no tales": every model call starts fresh with no memory, sees only what the owner listed, can emit only an allowed answer, and keeps nothing afterwards.

Background for the write-up: Dinur and Nissim (2003) showed that too many accurate answers let anyone rebuild the data, which Dwork and Roth call the Fundamental Law of Information Recovery; deciding refusals without the true value is "simulatable auditing" (Kenthapadi, Mishra and Nissim, 2005); "neither confirm nor deny" is the Glomar response.

## Rules
1. **The model never decides access. Code does.** Routing, consent, topics, allowed answers, bit budgets, floors, sealed subjects, dead and possessed lines all live in `core/` and are deterministic.
2. **Only allowed answers cross a line.** Model calls use a JSON schema whose `answer` field is an enum of the line's allowed answers, and the result is checked again in `core/`. Free text, numbers, names, quotes, file names and file contents never cross.
3. **The owner decides.** A line exists only when the target (or one of its owners) opens or approves it. Askers can only request one, with a reason; when approving, the owner can tighten what was asked for.
4. **For tables, the model parses and code answers.** The parser sees only the question, the line's topics and the owner's templates. `codeOnly` files are read by plain code; their values never reach any model.
5. **Files the owner didn't list are never opened.** `modelReads` files go into a prompt on the same machine and never into tickets, logs, Slack or API responses. Tickets keep the question, decision, value and bits; evidence (file, locator, hash; never contents) is shown only to the owner.
6. **Floors beat detectors.** Each secret has a floor shared by every caller: the auditor refuses any question whose answer could leave fewer possible values than the floor, however slowly or by however many people it is asked. The probe detector only raises the alarm and quarantines the line.
7. **Refusals never peek.** The auditor, the probe detector and sealed subjects decide from questions, lines and what has already been revealed, never from the true value, so a refusal reveals nothing.
8. **Sealed subjects: neither confirm nor deny.** One fixed reply, zero bits, no lookup, the same whether or not anything exists; no line may carry a sealed topic.
9. **Every "no" has a route.** Refusals offer "request a line" and, when configured, the company's access-request link with the question filled in. Never a workaround.
10. **Deny by default.** No line, a pending, closed, dead or possessed line, or an unknown person → nothing delivered, zero bits charged.
11. **Budgets are hard limits.** If an answer would exceed the weekly bits, deliver nothing and mark the line DEAD. Repeats and already-known answers cost nothing because they reveal nothing new.
12. **Idempotency.** The same call is never charged or delivered twice (Slack retries included: dedupe on the Slack event ID).
13. **Everything is audited** in a SHA-256 hash chain; `verifyChain` fails on any change, removal or reordering.
14. **The juror is advisory.** It can flag a question; it can never grant or deny access by itself.
15. **No real data in the repo.** `vaults/`, `data/` and `db/` hold sample content only. No MyKad numbers, phone numbers, real emails (use `@example.com`), real companies or bank details. The `check:pii` hook enforces this. Real files are only used locally from paths outside the repo.
16. **Secrets** (Slack tokens, familiar tokens, `GEMINI_API_KEY`) live in `.env` locally and in Vercel environment variables for the sandbox. Never in the repo, the browser bundle, logs, tickets or error messages.
17. **The hosted model only ever sees sample files.** In sandbox mode the vaults are the repo's sample files; real folders are only read in local mode by the local model. The Gemini free tier may use prompts to improve Google's products, so nothing real may be sent to it.
18. **Sandbox abuse limits**: per-IP and per-day model-call caps (see `tech.md`); past the cap, rules answer instead.

## Known limits (say so in the write-up)
- Sealed subjects are matched by keyword before routing and by the parser's judgment after a line is found; an unusual paraphrase can still slip through to normal routing, where allowed answers, floors and budgets still apply.
- A floor protects one number. Values that are combinations of others (totals and their parts) need floors on each, or answers can be differenced.
- When the data changes, knowledge resets, so an observer can tell that something changed (not what).
- "Viewing as" in the demo stands in for sign-in; a real deployment would use SSO.
