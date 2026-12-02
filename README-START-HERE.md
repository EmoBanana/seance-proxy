# Séance Proxy build kit · start here

**Séance Proxy**: tag a person or a team in Slack and their AI agent answers across the permission wall, through a revived 1920s switchboard, using a local model, with only one allowed answer ever crossing. **Answers, not access.**

Repos (no accent in names): `seance-proxy` (main entry) and `seance-familiar` (Kiro Crew app).

> Pitch line: "In 1920 Thomas Edison told The American Magazine he was building a phone to talk to the dead. He never finished it. We built the switchboard for AI agents."
> Heads-up: a "Switchboard" MCP where agents call each other already exists (Oct 2026). Lead with what it doesn't do: owner-approved answers instead of access, a model that never sees the numbers, floors no sequence of questions can beat, and a local model.

> **New in v3 (3 Dec): security upgrades, the Gemini sandbox and DevOps quotes.** If you already copied v2 into your repos, copy these over. Spec 1 is unchanged, so a run in progress can carry on.
> - `seance-proxy/.kiro/steering/`: `product.md`, `tech.md`, `structure.md`, `security.md`
> - `seance-proxy/prompts/`: `spec-1b-disclosure.md` (new) and specs 2, 3 and 4
> - `seance-proxy/data/` (people, lines, `sealed.json`) and `seance-proxy/vaults/` (a `vault-policy.json` per team, the new `devops/` folder)
> - `seance-proxy/.env.example`, `seance-familiar/.kiro/steering/product.md` and everything in `submission/`

---

## 1. What's real in this version
- **Slack tagging**: a Socket Mode bot running on your Mac (no public URL). Tag `@Wenn` or type `@secops` in a channel; the answer appears in the thread.
- **Local model**: Gemma 4 through Ollama on your Mac. Ollama's structured outputs force the reply to be exactly one allowed answer.
- **Real files**: team agents read whatever files are in their vault folder; your familiar reads your notes folder. Point them at real folders in Settings.
- **Kiro Crew**: Séance Familiar drafts your answers and waits for your approval in Crew.
- **Rules engine** with property-based tests and a hash-chained audit log.
- **Disclosure engine** (new, spec 1b): owner-approved lines, "the model parses, code answers" for tables, per-secret floors with an auditor that never looks at the real value, sealed subjects ("can neither confirm nor deny"), and a proper route for every refusal.
- **Three teams**: `@finops` (budget, vendors), `@secops` (compliance) and `@devops` (sales quotes priced in code from unit costs: `QUOTE_RM12K`, never the cost or margin).
- **Sandbox URL** for judges (Vercel): the same app with a built-in chat and the sample files, answered by the same Gemma 4 family through the Gemini API (your key, server-side only), because judges can't reach your Mac. If the daily quota runs out it answers with rules.

## 2. Why two repos?
Only for the **Best Kiro Crew App** prize: the rules ask for "a separate repo submission to a Kiro Crew app". Everything else is one repo.

## 3. What data?
The repo ships **sample files** in `seance-proxy/vaults/` (a Q4 budget CSV, approved vendors, purchase requests, a raw ledger that must never leak, regional compliance, a controls checklist, a pen-test summary, internal hostnames that must never leak, DevOps unit costs and a cloud invoice with vendor discounts that must never leak), one `vault-policy.json` per team (what the model may read, what only code may read, secrets with floors, answerable questions), `data/sealed.json` (sealed subjects) and sample notes in `seance-familiar/notes/`. The code reads them as real files. The repo and video are public, so no employer data goes in them; to try your own files, point the vault or notes paths at folders outside the repo.

## 4. Which Kiro, and which prizes

| Repo | Built in | Runs in | Prize |
|---|---|---|---|
| `seance-proxy` | Kiro IDE (specs + property tests are IDE-only) | your Mac (local) + Vercel (sandbox) | Resurrection, Overall, Best Demo |
| `seance-familiar` | Kiro IDE | **Kiro Crew** on your Mac | Best Kiro Crew App |

Also: blog post (2,000 credits) and Social Blitz (drafts in `submission/`). Best Startup, Ghost of Kiroween Past and student prizes only if they apply to you.

## 5. One-time setup tonight (about 45 minutes, 0 credits)

**A. Local model (start this first: it's a big download)**
1. Open the Ollama app (you already have `~/.ollama`). In Terminal: `ollama --version`.
2. `ollama pull gemma4:26b` and `ollama pull gemma4:12b`.
3. Test: `ollama run gemma4:26b --verbose "Reply with one word: ready"`.
4. Your Mac has 24 GB. With Kiro, Chrome and Slack open, check Activity Monitor → Memory. If memory pressure turns yellow or red, or a reply takes more than 10 seconds, use `OLLAMA_MODEL=gemma4:12b` instead (it's about half the size and still plenty for one-word answers).

**B. Slack (free workspace)**
1. Create a workspace, for example "Séance Demo", and a channel `#client-x`.
2. api.slack.com/apps → Create New App → From a manifest → paste `seance-proxy/slack-app-manifest.yml`.
3. Basic Information → App-Level Tokens → generate one with `connections:write` → that's `SLACK_APP_TOKEN` (`xapp-…`).
4. Install App → copy the Bot User OAuth Token → `SLACK_BOT_TOKEN` (`xoxb-…`).
5. In `#client-x`: `/invite @Seance`.
6. Invite a second account to play **Ana** (another email, in a second browser profile).
7. For you and Ana: profile → ⋮ → Copy member ID → paste into `data/people.json` (`slackUserId`).

**C. GitHub**
1. Create two **public** repos, `seance-proxy` and `seance-familiar`, choosing **MIT** under "Add a license".
2. Copy everything inside `seance-proxy/` (including hidden `.kiro` and `.env.example`) into the first, and `seance-familiar/` into the second.
3. In `seance-proxy`: `cp .env.example .env` and fill in the tokens. `.env` must not be committed.
4. Commit and push both.

**D. Gemini key for the sandbox (5 minutes)**
1. aistudio.google.com → **Get API key** → create it in a **new project** (for example `seance-sandbox`), so its quota is separate from anything else.
2. Never paste the key into a chat (this one included), an issue, or any file in the repo. It goes in exactly two places: your local `.env` and, at deploy time, Vercel → Project → Settings → Environment Variables as `GEMINI_API_KEY`, next to `MODE=sandbox` and `LLM_PROVIDER=gemini`.
3. Optional: Google Cloud console → APIs & Services → Credentials → your key → restrict it to the **Generative Language API**.
4. The free tier may use prompts to improve Google's products, which is why the sandbox only ever reads the sample files. Daily quota resets at midnight Pacific time (4 PM in KL).

**E. Kiro IDE**
Open `seance-proxy`. The Steering panel should show 5 files and the Hooks panel 3 hooks. Model: Auto.

## 6. Build order, credits and checkpoints (cap 3,000)

| Step | Spec prompt | Budget | Checkpoint |
|---|---|---|---|
| 1 | `prompts/spec-1-ledger.md` | 250 | `npm run typecheck` and `npm run test:core` pass |
| 1b | `prompts/spec-1b-disclosure.md` | 150 | `npm run test:core` passes with P8–P13 and the worked example |
| 2 | `prompts/spec-2-exchange-agents.md` | 650 | `npm test` passes, including "the number never reaches a model"; `npm run ollama:check` answers; "@secops is our EU environment compliant?" returns COMPLIANT locally and with `MODE=sandbox LLM_PROVIDER=gemini` |
| 3 | `prompts/spec-3-slack-bot.md` | 250 | Tagging `@secops` in `#client-x` gets a thread reply |
| 4 | `prompts/spec-4-ui.md` | 420 | Demo path (including the attack chips) works in the browser; sandbox deployed to Vercel with `MODE=sandbox` |
| 5 | `seance-familiar/prompts/spec-5-familiar.md` | 450 | Tagging `@Wenn` → draft in Crew → Approve → the Slack thread updates |
| — | Polish and fixes | 400 | |
| — | Reserve | 430 | **Total 3,000** |

**Overnight option:** `prompts/overnight-core.md` is specs 1 and 1b merged into one spec (about 400 credits), so a single unattended run builds the whole engine. In Kiro Web (app.kiro.dev, paid plans) it runs in Kiro's cloud sandbox with the laptop closed and opens a pull request; in Kiro IDE, plug in, keep the lid open and run `caffeinate -dimsu` in Terminal first.

Credit rules: use Auto (Opus about 2× only when stuck); run tasks from `tasks.md` instead of chatting; all hooks are shell commands (no credits); answering calls uses your local model, so the only Kiro credits at runtime are the nightly Crew report; send me errors and I'll write one precise fix prompt.

## 7. Schedule (KL time)

| When | Do |
|---|---|
| Wed 2 Dec, tonight | Start the model download, then setup B to E. Start spec 1 with **Run all tasks** before bed |
| Thu 3 Dec, early | Spec 1b (review the requirements, then **Run all tasks**) |
| Thu 3 Dec | Spec 2 (morning), spec 3 (afternoon), spec 4 + deploy the sandbox (evening) |
| Fri 4 Dec | Spec 5 (morning); record the video (afternoon); Devpost text, blog, social post; **submit by 10 PM** (hard deadline 6 AM Sat 5 Dec) |

## 8. Cut list (cut from the top if behind)
1. Séance table animation (keep the lines table).
2. Secrets page "who narrowed it" list (keep the Revealed-so-far bar).
3. The juror (keep the probe detector).
4. Evidence column in the audit log (owner receipts).
5. Familiar settings card and nightly report.
6. Slack user-group support (plain-text team tags are enough).
7. Sandbox composer polish.
Never cut: core property tests (P8 floor and P9 refusals-don't-peek above all), "the model parses, code answers", sealed subjects, owner-approved lines, schema-forced local answers, the bit budget, dead and possessed lines, Slack thread replies, the Familiar approve flow.

## 9. Testing with me
After each checkpoint, push and send me the repo link (and the Vercel URL after step 4). I'll clone it, run the tests, click through the sandbox demo in a headless browser, and send back screenshots plus one Kiro prompt per bug. You can also connect the project folder on your Mac so I can read it directly; I can't reach your Ollama from here, so model tests stay on your side.

## 10. Credit log

| Step | Budget | Used | Notes |
|---|---|---|---|
| 1 ledger | 250 | | |
| 1b disclosure | 150 | | |
| 2 exchange-agents | 650 | | |
| 3 slack-bot | 250 | | |
| 4 ui | 420 | | |
| 5 familiar | 450 | | |
| Polish | 400 | | |
| **Total** | **≤ 3,000** | | |

## 11. Kit contents
```
seance-proxy/        → main repo
  .kiro/steering/    product, tech, structure, security, style
  .kiro/hooks/       core tests on save, fake-data guard, typecheck after each task
  prompts/           specs 1, 1b, 2, 3, 4, and overnight-core (1 + 1b in one)
  vaults/finops/     sample budget, vendors, requests, raw ledger, vault-policy.json
  vaults/secops/     sample regions, controls, pen test, internal infra, vault-policy.json
  vaults/devops/     sample unit costs, cloud invoice, vault-policy.json (quotes)
  data/              people (jacks + Slack IDs), seed lines (one awaiting approval), sealed subjects
  slack-app-manifest.yml, .env.example
seance-familiar/     → Kiro Crew app repo
  .kiro/steering/    product, tech, crew-reference
  .kiro/hooks/       UI build on save, backend tests on save
  app.json, agents/familiar.json, skills/, notes/
  prompts/           spec 5
submission/          demo script, Devpost text, Kiro write-up, Crew write-up, blog, social post
```
