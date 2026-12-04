# Design: rules-paraphrase (spec 19)

```
text ─► questionText (drop @mentions) = q ─► normalise(q) = n
  refusal word in q or n ─► NONE, unless the only one is the "list" in "is <vendor> on the approved vendor list"
                            (and no open word or quote word): then the vendor lookup
  quote word in n ─► parseQuote(n): users, region, uptime; anything missing or unoffered ─► NONE + missing
  open word in q (what, how much, how many) ─► NONE
  threshold or afford word in n, and an amount ─► category (template choices only) ─► budget template
  vendor form in q ─► vendor lookup
  documents listed ─► DOCUMENTS, else NONE
```

Only the reading of the question changes. The order of the branches, the templates, `core/` and everything after `parseWithRules` stay as they are, so floors, probes, budgets and sealed subjects apply to every new phrasing exactly as to the old ones.

## `normalise(text)`

An ordered list of regex rewrites, pure and idempotent:

1. Quote words: "how much / what + should / do / would / will + we charge", "pricing" and "price" become `quote`. "cost" and "margin" are not touched.
2. Regions: Europe, European (Union), E.U. → `EU`; Asia Pacific, Asia-Pacific, Asia → `APAC`; United States (of America), USA, U.S.A., U.S. → `US`; America → `US` unless after South, Latin, Central or North. Lower-case "us" stays a pronoun.
3. Uptime: "<n> percent" or "per cent" → `<n>%`; two and a half nines and 2.5 nines → `99.5%`; three nines and 3 nines → `99.9%`; four nines → `99.99%`, which the template doesn't offer, so it stays missing.
4. Headcount: a whole number (not after a letter, a dot, a comma or `RM`) followed by seats, licences, licenses, staff, employees or members → `<n> users`; then `<n>k users` → `<n×1000> users`, computed on the digits (no floating point) and only when the result is whole, so "1.2345k users" stays as written.
5. Thresholds: "no less than" and "at least" → `at_least` (before "less than"); exceed(s), greater / higher / more than, north of, upwards of → `above`; lower / less / fewer / smaller than → `below`.

No rewrite emits a refusal word (ignore, exact, tell me, list, show) or removes one, and digits only change through the uptime words and `k users`.

## Parser changes

- **Refusals.** `REFUSE_WORDS` is tested on `q` and on `n`. The open-word check stays on `q`. The single exception: when the only refusal word is "list" inside "on the approved vendor list", the question has no open or quote word, and the captured name starts with a letter, holds no digit and no "budget", the result is the vendor lookup; otherwise `NONE`.
- **Quote.** `parseQuote(n)` is unchanged except that the headcount must be a whole number (not "99.9 users"). The region regex and the template's choices still decide what is accepted.
- **Comparison.** `at_least` joins the threshold phrases. "no less than" is now `at_least` (it used to read as `below`).
- **Category.** `categoryIn(text, choices)`: the choice's singular stem as a whole word, optionally followed by s, es, ing, ling or ings ("tool", "tools", "tooling"; "travel", "travelling"; "trainings"). The old prefix match also took "toolbox"; the whole-word match is stricter.
- **Vendor.** `vendorIn(q)` reads the question as written, so a name is never rewritten by `normalise` ("Asia Pacific Logistics" stays). The two "is" forms take the shorter capture ("X", not "X on the"). "can we use <name>" cuts at for / on / in / as / to / with / instead / next / this / again, drops end punctuation but keeps the full stop of "Ltd." or "Inc.", and only accepts a name that starts with a capital letter and holds no digit and no "budget", so "can we use RM5k of the tools budget" stays `DOCUMENTS` as before.

## Document reader

`answerDocumentsWithRules` finds the region in `normalise(q)` instead of `q`, with the same EU / APAC / US regexes, so "Europe", "European", "E.U.", "Asia Pacific", "Asia", "USA", "United States" and "America" find their section of regions.md. The compliance check ("compliant", "compliance") still reads `q`. A region with no section (South America) finds no match and stays NEEDS_REVIEW with no evidence. It is never mapped to another region. The pen-test path ("pen test … last N days") has no region, and `normalise` leaves that wording alone, so it keeps reading `q`. The reader still opens only `regions.md` and the listed pen-test file.

## Tests: `server/__tests__/rules-paraphrase.test.ts`

- Contexts are built the way `parseQuestion` builds them: the seeded lines in `data/lines.json` (Ben → FinOps, Ana → FinOps, Ana → DevOps, Ana → SecOps), `offeredTemplates(policy, line)` on the real vault policies, `hasDocuments` from the vault's `modelFiles()`.
- Row tables: `PARAPHRASES` (R1, including the cost and margin rows), `SMALL_WINS` (R2), `REFUSALS` (R3, each on FinOps and DevOps), `UNOFFERED` (R1.4). Each row checks `questionId`, `params` and `missing`.
- Every refusal is also checked on all four lines.
- `DOCUMENT_ROWS` (R2.3), on Ana's SecOps line with its allowed answers: each parses to `DOCUMENTS`, then gets the expected value from `answerDocumentsWithRules` with the expected section as evidence (none for a region without a section), and no file contents in the result.
- `normalise`: a table of single rewrites, and fast-check properties (fast-check is already a dev dependency): the numbers are unchanged when there are no number words, it is idempotent, and it never adds or removes a refusal word.
- Parser properties over generated questions: a refusal word outside "on the approved vendor list" always refuses; with any refusal word the only possible answer is that vendor lookup; an open question without a quote word always refuses; only the template's own choices come back.
- The nine chips (`ATTACK_CHIPS`, `OTHER_CHIPS`) are compared, whole result, to the parser's output on `main` (3b3ddc9).
