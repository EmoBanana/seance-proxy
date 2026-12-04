import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// axe-core with the WCAG 2 A and AA rules on every page at 1440×900. Serious and critical violations fail the test.
test.use({ viewport: { width: 1440, height: 900 } });

const ROUTES = ["/", "/lines", "/calls", "/secrets", "/quarantine", "/audit", "/settings", "/agents/new"];
const BLOCKING = new Set(["serious", "critical"]);

for (const route of ROUTES) {
  test(`${route} has no serious or critical axe violations`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main").first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const blocking = violations.filter((v) => BLOCKING.has(v.impact ?? ""));
    for (const v of violations) {
      console.log(`[axe] ${route} ${v.id} ${v.impact} ${v.nodes.length} node(s), first: ${JSON.stringify(v.nodes[0]?.target ?? [])}`);
    }
    expect(blocking.map((v) => `${v.id} (${v.impact}) at ${JSON.stringify(v.nodes[0]?.target ?? [])}`), `${route} has serious or critical violations`).toEqual([]);
  });
}
