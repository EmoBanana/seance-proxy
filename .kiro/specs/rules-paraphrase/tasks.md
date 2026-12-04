# Tasks: rules-paraphrase (spec 19)

Change only `server/agents/rules.ts` and its tests. Do not touch `core/`, the templates, the vault data, the model prompts, the guided-demo chips or `mcp/`. No new dependency. Nothing that refuses today may start answering, except the paraphrases this spec asks for.

- [x] 1. Branch `rules-paraphrase` from `main` (3b3ddc9)
- [x] 2. `normalise(text)` in `rules.ts`: quote words, regions, uptime, headcount and `k users`, thresholds; pure, idempotent, no invented numbers (R1.1 to R1.3)
- [x] 3. `parseWithRules` reads refusals from the question as written and after `normalise`; the rest reads the normalised text; `at_least` as a threshold phrase (R1, R3.2)
- [x] 4. Quote: whole-number headcount; unoffered uptime and region stay `missing` (R1.4)
- [x] 5. `categoryIn`: singular, plural and -ing forms as whole words, template choices only (R2.2)
- [x] 6. `vendorIn`: "is X approved", "is X on the approved vendor list", "can we use X", suffixes kept as written; the vendor-list exception to the refusal words (R2.1, R3.2)
- [x] 7. `server/__tests__/rules-paraphrase.test.ts`: the row tables (R1, R2, R3, unoffered), `normalise` table and properties, parser properties, the nine chips against `main` (R4.1, R4.2)
- [x] 7a. `answerDocumentsWithRules` reads the region after `normalise`; the pen-test path is unchanged; `DOCUMENT_ROWS` for "are we compliant in Europe?", "is our Asia Pacific environment compliant?" and neighbours (R2.3)
- [x] 8. Before-and-after comparison against `main`'s parser for every row, the chips on every line, and a 200,000-question fuzz (not committed)
- [x] 9. typecheck, test, test:leak, test:vercel, check:pii, build, full e2e, the mcp tests and the familiar's pytest, with no retries (R4.3, R5.1)
- [x] 10. One PR into `main` with the before-and-after table (R5.2, R5.3)
