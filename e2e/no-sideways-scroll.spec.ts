import { expect, test, type Page } from "@playwright/test";

// At phone width no page scrolls sideways: only the scrollers inside it (board, Grid, Ledger table, tab row) may.
test.use({ viewport: { width: 390, height: 844 } });

const ROUTES = ["/", "/calls", "/secrets", "/quarantine", "/audit", "/settings", "/agents/new"];

const sideways = (page: Page) => page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));

async function expectNoSideways(page: Page, label: string) {
  const { scrollWidth, innerWidth } = await sideways(page);
  expect(scrollWidth, `${label} scrolls sideways`).toBeLessThanOrEqual(innerWidth);
}

test("no page scrolls sideways at 390×844", async ({ page }) => {
  // Each visitor has a private exchange, so ring one call here: The Ledger then has a real table to check.
  await page.goto("/calls");
  await page.getByTestId("attack-1").click();
  await expect(page.getByTestId("call-card")).toHaveCount(1);

  await page.goto("/lines");
  const view = page.getByRole("group", { name: "Board view" });
  await expect(page.getByTestId("board-face")).toBeVisible();
  await expectNoSideways(page, "/lines (Cords)");
  await view.getByRole("button", { name: "Grid" }).click();
  await expect(page.getByTestId("bay-grid")).toBeVisible();
  await expectNoSideways(page, "/lines (Grid)");

  for (const route of ROUTES) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    if (route === "/audit") await expect(page.locator("table")).toBeVisible();
    await expectNoSideways(page, route);
  }
});
