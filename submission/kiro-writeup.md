# How we used Kiro (draft: fill the [brackets])

## Surfaces: IDE, CLI and Crew
- **Kiro IDE** built both repos with spec-driven development and property-based testing (IDE-only).
- **Kiro CLI** runs underneath **Kiro Crew** on the Mac.
- **Kiro Crew** hosts Séance Familiar: its page, backend, approvals and a nightly schedule. The IDE is where we designed and verified; Crew is where the familiar lives and keeps working.
- Planning and these drafts were prepared with Claude; all application code was generated in Kiro.

## Specs
Six Feature specs: `ledger`, `disclosure`, `exchange-agents`, `slack-bot`, `ui` (design-first) and `familiar`. Requirements in EARS form, for example: "WHEN delivering would make spentMillibits exceed budgetMillibits in the current window, THE engine SHALL deliver nothing, set the line to DEAD and return DEAD_LINE." [How many tasks each produced; what you changed during review.]

## Property-based testing
Thirteen properties, fast-check, [N] runs each: P1 budget never exceeded · P2 only allowed answers delivered · P3 closed and pending lines never deliver or charge · P4 idempotent answers · P5 audit chain verifies and detects tampering · P6 cost function · P7 deny by default · P8 no sequence of questions from any callers pins a secret below its floor · P9 refusals never depend on the true value · P10 sealed questions get an identical reply · P11 nothing crosses a line the owner didn't approve · P12 repeats are free · P13 evidence is shown only to owners. [A counterexample Kiro found and the shrunk input.]

## Hooks (shell commands, so zero credits)
`core-tests-on-save`, `fake-data-guard` (blocks real-looking personal data in sample files), `typecheck-after-task`; in the Crew repo, `ui-build-on-save` and `backend-tests-on-save`.

## Steering
`product`, `tech`, `structure`, `security` (always) and `style` (fileMatch on UI files only). In the Crew repo, `crew-reference` gave the agent verified Crew App facts.

## Custom agents and skills
The Crew app ships a `familiar` agent limited to the call log, and two skills. `answer-a-summons` doubles as the instructions for the local Gemma model.

## Credits
| Step | Credits |
|---|---|
| ledger | [ ] |
| disclosure | [ ] |
| exchange-agents | [ ] |
| slack-bot | [ ] |
| ui | [ ] |
| familiar | [ ] |
| Polish | [ ] |
| **Total** | [ ] of a 3,000 budget |
Answering calls uses the local model (or plain code for tables), so runtime credit use is only the nightly Crew report.
