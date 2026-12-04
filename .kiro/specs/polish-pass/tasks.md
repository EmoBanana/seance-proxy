# Tasks: polish-pass (spec 12)

- [x] 1. `Select`: no native arrow, 14px/38px padding, inset `ChevronDown`, `wrapClassName`; every select uses it (builder's file select included)
- [x] 2. Shell: main `pt-8 pb-16`; side menu `pt-[22px] pb-4`, 16px edges under 820px
- [x] 3. Board: `showLabels` (760px) and `showGhost` (860px) from the measured face width, with unit tests for both thresholds
- [x] 4. Builder: per-step `submitted`, `shownIssues` by step, general issues tied to their step; unit test that step 2 starts calm
- [x] 5. The Line: `askAsDefault` (viewer, else first person with a line), lines passed from `TryDrawer`, short placeholder under 480px; tests updated
- [x] 6. The Desk: `AdminControls` with one token for Test model, Reset and Advance; `ModelSection` without a token; 12px under the status line; tests updated
- [x] 7. The Vault: "You don't own any secrets." and "View as <team>", with a test
- [x] 8. typecheck, test, test:leak, test:vercel, check:pii, build, test:e2e
- [x] 9. Finish: screenshots on `screenshots/polish-pass`, PR into main
