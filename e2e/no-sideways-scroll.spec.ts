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
    await expectNoSideways(page, route);
  }
});
