import { expect, test } from "@playwright/test";

// The Welcome page at /: no side menu, the headline, and a way into the exchange.
test("the landing page says 'Number, please?' and 'Enter the exchange' leads to the switchboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Number, please?" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "The exchange" })).toHaveCount(0); // no side menu here
  await page.getByRole("link", { name: "Enter the exchange" }).first().click();
  await expect(page).toHaveURL(/\/lines$/);
  await expect(page.getByRole("heading", { level: 1, name: "Number, please?" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "The exchange" })).toBeVisible();
});
