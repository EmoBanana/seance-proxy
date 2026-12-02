# Best Kiro Crew App: Séance Familiar (draft for the Devpost field)

**Repo:** https://github.com/[you]/seance-familiar

Kiro Crew is a personal workspace: no account system, and nothing lets one person's Crew safely answer another person's agent. **Séance Familiar gives your Crew a seat at the Séance Proxy table.**

## Features and functionality
- **Answers when you're tagged in Slack**, using a local Gemma 4 model through Ollama that reads your notes folder on your Mac. Only one allowed answer is sent.
- **Ask-first approvals**: the draft rings on the Familiar page with a sidebar badge and a toast; nothing is sent until you approve (and you can pick a different allowed answer).
- **Pull my plugs**: one switch closes every line into your jack.
- **Nightly summons report** on a Crew schedule: calls answered, bits spent, suspicious callers. Crew's agent only reads the call log, never your notes.
- **Zero-cost waiting**: the backend polls; no model runs until someone tags you.

## Crew features used
App manifest; a scoped `familiar` agent; two skills (one doubles as the local model's instructions); a Python backend behind Crew's signed reverse proxy; a React page using the App SDK (`useAppApi`, `useNavBadge`, `useNotify`); a cron job; read-only agent folders (`agentReadOnlyDirs`); Crew's audit log.

## Install
`kirocrew app install https://github.com/[you]/seance-familiar --ref main`, enable it, then set the Séance Proxy URL, token, notes folder and Ollama model in its settings.
