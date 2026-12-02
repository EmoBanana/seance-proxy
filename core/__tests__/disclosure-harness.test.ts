import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scenario } from "./arbitraries";
import { runDisclosure } from "./disclosure-harness";

// Guards the property tests against passing for the wrong reason: the generators must reach the
// interesting decisions often enough.
describe("disclosure scenarios", () => {
  it("reach every decision the properties care about", () => {
    const seen: Record<string, number> = {};
    for (const sc of fc.sample(scenario({ reseal: true }), 300)) {
      for (const st of runDisclosure(sc.secret, sc.truth, sc.budgets, sc.ops).steps) {
        if (st.decision) seen[st.decision] = (seen[st.decision] ?? 0) + 1;
      }
    }
    for (const d of ["CONNECT", "DELIVERED", "REFUSED_FLOOR", "ALREADY_KNOWN", "POSSESSED", "REPEAT"]) {
      expect(seen[d] ?? 0, `${d} should occur (saw ${JSON.stringify(seen)})`).toBeGreaterThan(5);
    }
  });
});
