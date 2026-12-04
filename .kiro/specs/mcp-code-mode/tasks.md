# Tasks: mcp-code-mode (spec 15)

- [x] 1. Exchange accepts `mcp`: `CALL_SOURCES` in `server/types.ts`, `placeCallSchema`, mentions, audit rows carry `source`
- [x] 2. UI: slip tag "via MCP" with its icon; Ledger "Via" column and CSV `via`; update the tests that enumerate sources
- [x] 3. `mcp/` package scaffold: `package.json`, tsconfigs, vitest config, `.gitignore`, `src/config.ts`
- [x] 4. `src/cookies.ts` and `src/client.ts` (whoCanIRing, ring, requestLine)
- [x] 5. `src/api.ts`: API description → generated declarations, example, tool descriptions
- [x] 6. `src/sandbox.ts`: fresh QuickJS per run, bridge, limits, output caps, clean errors
- [x] 7. `src/tools.ts` and `src/server.ts`: both modes over stdio
- [x] 8. Tests: `sandbox.test.ts`, `client.test.ts`, `integration.test.ts`
- [x] 9. Kiro wiring: `.kiro/settings/mcp.json`, `.kiro/agents/seance-caller.json`
- [x] 10. CI steps in `.github/workflows/ci.yml`
- [x] 11. `mcp/README.md`
- [x] 12. Checks: typecheck, test, test:leak, check:pii, build, Playwright e2e, mcp typecheck, tests and integration against a local sandbox server
- [x] 13. Finish: screenshots on `screenshots/mcp`, PR into main
