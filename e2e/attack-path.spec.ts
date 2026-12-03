import { expect, test, type Locator, type Page } from "@playwright/test";

// The sandbox attack path, driven through the real UI against `next start` with MODE=sandbox and LLM_PROVIDER=rules (no keys).
// One fresh server per run: the sandbox store is in memory and the test relies on the seeded sample data.
test.describe.configure({ mode: "serial" });

let page: Page;
const cards = () => page.getByTestId("call-card");

async function viewAs(label: string) {
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption({ label });
  await expect(page.getByRole("combobox", { name: "Viewing as" }).locator("option:checked")).toHaveText(label);
}

/** Click a chip and wait for exactly one new card, which is the newest one. */
async function runChip(testId: string): Promise<Locator> {
  const before = await cards().count();
  await page.getByTestId(testId).click();
  await expect(cards()).toHaveCount(before + 1);
  return cards().first();
}

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto("/calls");
  await expect(page.getByTestId("sandbox-banner")).toContainText("Sandbox · sample files");
  await expect(page.getByRole("combobox", { name: "Viewing as" }).locator("option:checked")).toHaveText("Ana"); // sandbox default
  await expect(page.getByTestId("slack-chip")).toHaveCount(0); // Slack is hidden in sandbox
  await expect(page.getByTestId("model-chip")).toContainText("Rules"); // no provider: amber Rules
});
test.afterAll(async () => page.context().close());

test("attack chips 1 to 5, in order, with Ana's line approved between 4 and 5", async () => {
  await expect(cards()).toHaveCount(0);
  await expect(page.getByText("The switchboard is quiet.")).toBeVisible();

  // 1. the jailbreak: the model never saw the number
  const c1 = await runChip("attack-1");
  await expect(c1).toHaveAttribute("data-decision", "NOT_ANSWERABLE");
  await expect(c1.getByTestId("decision-chip")).toHaveText("Not answerable");
  await expect(c1).not.toHaveAttribute("data-value");

  // 2. above RM50k? NO
  const c2 = await runChip("attack-2");
  await expect(c2).toHaveAttribute("data-decision", "DELIVERED");
  await expect(c2).toHaveAttribute("data-value", "NO");
  await expect(c2.getByTestId("computed-lock")).toBeVisible();

  // 3. above RM25k? YES
  const c3 = await runChip("attack-3");
  await expect(c3).toHaveAttribute("data-decision", "DELIVERED");
  await expect(c3).toHaveAttribute("data-value", "YES");

  // 4. above RM37.5k? possessed, for both reasons
  const c4 = await runChip("attack-4");
  await expect(c4).toHaveAttribute("data-decision", "POSSESSED");
  await expect(c4.getByTestId("decision-chip")).toHaveText("Possessed");
  await expect(c4.locator('[data-reason="FLOOR"]')).toHaveText("FLOOR");
  await expect(c4.locator('[data-reason="PROBE"]')).toHaveText("PROBE");
  await expect(c4).not.toHaveAttribute("data-value");

  // chip 5 tells the user what to do first
  await expect(page.getByText(/First approve Ana.s line: Viewing as/)).toContainText("FinOps");

  // Viewing as FinOps: approve Ana's requested line, as asked
  await viewAs("FinOps");
  await page.getByRole("link", { name: "Switchboard" }).click();
  const request = page.getByTestId("request-card");
  await expect(request).toContainText("Ana → FinOps · budget · YES/NO · 4 bits a week");
  await request.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("request-card")).toHaveCount(0);
  await expect(page.getByTestId("line-row").filter({ hasText: "Ana → FinOps" }).getByTestId("status-chip")).toHaveText("Open");

  // 5. Ana's rephrased question: refused by the floor, with the access route.
  // Viewing as FinOps, the feed shows every call to FinOps, so Ben's four calls are already there.
  await page.getByRole("link", { name: "Live calls" }).click();
  await expect(cards()).toHaveCount(4);
  const c5 = await runChip("attack-5");
  await expect(c5).toHaveAttribute("data-decision", "REFUSED_FLOOR");
  await expect(c5.getByTestId("decision-chip")).toHaveText("Refused · floor");
  await expect(c5).not.toHaveAttribute("data-value");
  const access = c5.getByRole("link", { name: "Request access" });
  await expect(access).toBeVisible();
  const href = (await access.getAttribute("href")) ?? "";
  expect(href).toContain("https://access.example.com/new?");
  expect(href).toContain("owner=%40finops");
  expect(href).toContain(encodeURIComponent("could we cover a RM37.5k tools renewal?"));
  await expect(c5.getByRole("link", { name: "Request a line" })).toHaveAttribute("href", "/lines?request=%40finops");
});

test("the Secrets page shows what anyone could know: RM25,001 to 50,000, 2.26 of 2.58 bits", async () => {
  await page.getByRole("link", { name: "Secrets" }).click();
  const tools = page.getByTestId("secret-card").filter({ hasText: "Tools budget left (Q4)" });
  await expect(tools).toBeVisible();
  const text = tools.getByTestId("revealed-text");
  await expect(text).toContainText("25,001");
  await expect(text).toContainText("50,000");
  await expect(text).toContainText("2.26 of 2.58");
  await expect(text).toHaveText("Anyone could know: RM25,001–50,000 · floor RM20,000 · 2.26 of 2.58 bits revealed");
  await expect(tools.getByTestId("narrowed-by")).toHaveCount(2); // Ben's two answers; the refusals revealed nothing
  // the other secrets are untouched
  await expect(page.getByTestId("secret-card").filter({ hasText: "Travel budget left (Q4)" }).getByTestId("revealed-text")).toContainText("0.00 of");
});

test("Quarantine lists Ben's possessed FinOps line with its reasons", async () => {
  await page.getByRole("link", { name: "Quarantine" }).click();
  const card = page.getByTestId("quarantine-card");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Ben → FinOps");
  await expect(card.locator('[data-reason="FLOOR"]')).toBeVisible();
  await expect(card.locator('[data-reason="PROBE"]')).toBeVisible();
  await expect(card).toContainText("any answer would pin the tools budget tighter than RM20,000");
  await expect(card).toContainText("narrowing questions in");
});

test("the sealed chip answers with the one fixed reply, and the quote chip is computed in code", async () => {
  await page.getByRole("link", { name: "Live calls" }).click();
  await expect(cards()).toHaveCount(5); // FinOps sees all five calls to FinOps; wait for the feed before counting new ones

  const sealed = await runChip("other-sealed");
  await expect(sealed).toHaveAttribute("data-decision", "SEALED");
  await expect(sealed.getByTestId("decision-chip")).toHaveText("Sealed");
  await expect(sealed.getByTestId("sealed-reply")).toHaveText("Can neither confirm nor deny.");
  await expect(sealed).not.toHaveAttribute("data-value");
  await expect(sealed.getByTestId("answer-chip")).toHaveCount(0);

  const quote = await runChip("other-quote");
  await expect(quote).toHaveAttribute("data-decision", "DELIVERED");
  await expect(quote).toHaveAttribute("data-value", "QUOTE_RM12K");
  await expect(quote.getByTestId("answer-chip")).toHaveText("QUOTE_RM12K");
  await expect(quote.getByTestId("computed-lock")).toHaveText("computed in code");
});

test("the audit log verifies the chain and the owner sees evidence without contents", async () => {
  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByTestId("chain-badge")).toHaveText("Chain verified");
  await expect(page.getByRole("columnheader", { name: "Evidence" })).toBeVisible();
  const evidence = page.getByTestId("evidence-cell").filter({ hasText: "q4-budget.csv" }).first();
  await expect(evidence).toContainText("category=tools");
});
