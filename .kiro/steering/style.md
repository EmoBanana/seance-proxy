---
inclusion: fileMatch
fileMatchPattern: ["app/**/*.tsx", "app/**/*.css", "components/**/*.tsx"]
---

# Visual style: spooky, but clean and obvious

Clarity first, haunting second. A new user should understand the screen in five seconds. Spooky touches are small, purposeful and never block reading.

## Foundations
- Dark theme only. Background `#0B0C10`, surfaces `#14161C`, raised `#1B1E26`, borders `#262A35`, text `#E7E9F0`, muted `#9BA1B5`.
- One accent: ectoplasm teal `#7DF9D8` (focus, open lines, primary buttons). Status colours: amber `#F5B84B` (ringing / waiting), red `#FF5C7A` (possessed), slate `#5B6275` (dead or closed).
- Type: Inter (or the system UI font) for everything; a single display face (for example Cormorant Garamond) only for the "Séance Proxy" wordmark.
- shadcn/ui components, 8 px spacing grid, rounded-xl cards, generous whitespace, WCAG AA contrast.

## Plain words first
Use plain labels with a light spooky flavour in helper text, not the other way round:
- "Lines" (who can ask whom), "Allowed answers", "Bits per week", "Ask before answering".
- Status chips: **Open**, **Ringing**, **Dead** ("out of bits until Monday"), **Possessed** ("quarantined: suspicious questions"), **Closed**.
- "Quarantine" page with the subtitle "the crypt".
- Empty states speak like an old operator: "No lines yet. Number, please?"

## Spooky touches (each one means something)
- **The séance table**: on the Lines page, people and teams sit around a round table; open lines are soft glowing threads across it. Hover a thread to see its allowed answers and bits left.
- **Candles**: a seat's candle flickers while a call to it is ringing, and goes out when answered.
- **Dead line**: the thread flattens like a heart monitor and turns slate.
- **Possessed line**: the thread glitches red, then fades into the Quarantine list.
- A faint fog gradient at the bottom of the window, almost invisible.
- Respect `prefers-reduced-motion`: replace all motion with instant state changes.

## Layout
- Top bar: wordmark, status chips for **Model** (model name), **Slack**, **Familiar**, and a mode badge (Local or Sandbox).
- Left nav: Lines, Live calls, Secrets, Quarantine, Audit log, Settings.
- No real brand logos; no copyrighted sounds (any sound is Web Audio, off by default).
