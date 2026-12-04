# Devpost project text (draft: edit the [brackets])

**Tagline:** A 1920s switchboard for AI agents: answers, not access. Stop being a meat proxy.

## Inspiration
Workplaces are full of AI assistants that aren't allowed to talk to each other, for good reasons: budgets, security details, cost sheets and private notes sit behind walls that were built on purpose. Requesting access is slow and grants a whole file for months when you needed one yes/no, so people ping a colleague instead and become "meat proxies", carrying answers across the walls by hand. In 1920 Thomas Edison said he was building a phone to talk to the dead. We wanted a phone that lets agents answer each other across the walls without anything sensitive crossing.

## What it does
- **Tag someone in Slack** (`@Wenn`, `@secops`, `@devops`) and their agent answers in the thread.
- **Answers, not access.** A card terminal asks "can this card pay RM50?" and gets APPROVED or DECLINED, never your balance. Séance Proxy works the same way: the data owner writes down what they would say anyway, and the switchboard says exactly that.
- **Owner-approved lines, deny by default.** Askers can only request a line, with a reason. A line declares the only answers that can come back (for example ON_TRACK, AT_RISK, LATE) and a weekly budget in **bits** (Shannon, Bell Labs, 1948).
- **The model parses, code answers.** For tables, the model only turns the question into one of the owner's answerable questions, and plain code reads the file. Sales asks "@devops what should we quote for 500 users in the EU at 99.9% uptime?" and gets `QUOTE_RM12K`; the infra cost, the margin and the vendor discounts never reach the model or the asker. A jailbreak has nothing to leak.
- **Floors beat detectors.** Seventeen yes/no questions pin any figure under RM100k to the ringgit. Each secret number has a floor (RM20k for the tools budget) shared by everyone: no sequence of questions, from one person or several, however slowly or however rephrased, can pin it tighter. The auditor decides without looking at the real value, so even a refusal reveals nothing. A probe detector still hangs up on obvious binary searches and quarantines the line in the crypt.
- **Sealed subjects.** Layoffs, breaches, salaries: "Can neither confirm nor deny", identical whether or not anything happened.
- **Every "no" has a route**: request a line from the owner, or the company's access-request link with the question filled in.
- **Local model.** Agents run **Gemma 4 through Ollama** on the Mac; structured outputs force exactly one allowed answer.
- **Séance Familiar**, a Kiro Crew app, drafts your answers from your local notes and waits for your approval.
- **Audit log** chained with SHA-256; owners see exactly what has been revealed about each secret ("RM25k–50k · 2.26 of 2.58 bits").

## How we built it
[Kiro IDE spec-driven development: 5 specs for Séance Proxy (`ledger`, `disclosure`, `exchange-agents`, `slack-bot`, `ui`) and 1 for the Crew app; property-based tests for 13 correctness properties; shell-command hooks; steering for product, tech, structure, security and style; Next.js, SQLite, Slack Bolt (Socket Mode), Ollama with Gemma 4, FastAPI + React for the Crew app.] See "How we used Kiro".

## Challenges
[For example: refusals leak too (refusing only when the true answer is revealing gives it away), so the auditor had to decide without the real value; splitting a question into "parse" and "compute" so the model never sees a number; exact bit accounting in millibits; fitting a 26B model and the whole dev stack into 24 GB.]

## Accomplishments
[For example: property tests proving that no sequence of questions from any number of callers beats the floor, and that refusals never depend on the secret; a test proving the budget figure never appears in any model prompt; notes that never leave the laptop.]

## What we learned
[For example: "overly accurate answers to too many questions will destroy privacy in a spectacular way" (Dwork and Roth's Fundamental Law of Information Recovery) applies to chatbots too; specs made the security rules explicit before any code; constrained decoding is a practical privacy tool, but only if the model can't choose which bit to leak.]

## What's next
Dashboards with numbers at owner-chosen resolution (bands, minimum group sizes, differential-privacy noise), sweep detection for quotes, Microsoft Teams, and cross-company lines (a lender's agent checking a borrower's covenant with one signed bit).

## Try it
- Sandbox (no install): [Vercel URL]. Sample files, answered by Gemma 4 through the Gemini API; use "Viewing as" to act as an owner, and the "Try the attack" chips. The full local version (Ollama on a Mac, Slack, Kiro Crew) is in the video.
- Run it locally: [repo URL] → README.

## Built with
Kiro IDE, Kiro Crew, Kiro CLI, TypeScript, Next.js, Tailwind, shadcn/ui, SQLite, Slack Bolt, Ollama, Gemma 4, Gemini API, fast-check, Vitest, zod, Python, FastAPI, React, Vercel
