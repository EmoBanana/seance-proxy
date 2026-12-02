---
inclusion: always
---

# Product: Séance Familiar (a Kiro Crew app)

Kiro Crew is a personal workspace: it has no account system, and nothing lets one person's Crew safely answer another person's agent. **Séance Familiar turns your Crew into your seat at the Séance Proxy table.**

## What it does
- Registers your personal jack (for example `@wenn`) with Séance Proxy and waits for calls. Waiting costs nothing: the backend polls; no model runs until someone tags you.
- When a colleague tags you in Slack, the backend reads **your notes folder on this Mac** and asks the **local Gemma 4 model through Ollama** for exactly one allowed answer (schema-constrained). Your notes never leave the Mac, not even to a cloud model.
- For "ask first" lines, the draft waits on the Familiar page (with a badge in Crew's sidebar) until you press **Approve** or **Deny**.
- **Pull my plugs** closes every line into your jack in one click.
- A nightly Crew schedule runs the Kiro `familiar` agent to write a summons report from the call log only (it never sees your notes).
- Crew's own audit log records every agent action.

## Promise
Your notes are read only by a model running on your own Mac. The only thing that crosses the wire is one allowed answer per call.

## What the Exchange already did
Séance Proxy applies sealed subjects, owner consent (you approve every line into your jack), repeats and the probe detector **before** a call reaches your Familiar. The Familiar only ever sees calls that were allowed, and it never needs to re-check them.
