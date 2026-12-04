import { expect, test } from "@playwright/test";

// The guided tour follows the room: when the visitor's sandbox room is lost (idle, recycled, another instance), the
// tab's stored tour restarts on the fresh room instead of carrying on at a step the new exchange never saw.
// Sandbox mode, rules provider. One context at 1440×900.
test.setTimeout(15_000);

test("a lost room restarts the tour, and the full run still ends with Ben possessed", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    const cards = () => page.getByTestId("call-card");
    const step = () => page.getByTestId("guided-step");
    const notice = () => page.getByText("Your exchange started over, so the tour did too.");
    const ring = async (n: number) => {
      const before = await cards().count();
      await page.getByTestId(`attack-${n}`).click();
      await expect(cards()).toHaveCount(before + 1);
      return cards().first();
    };

    // 1. Steps 1 and 2 on the first room.
    await page.goto("/calls");
    await expect(step()).toHaveText("Step 1 of 5");
    await ring(1);
    await ring(2);
    await expect(step()).toHaveText("Step 3 of 5");
    await expect(notice()).toHaveCount(0);

    // 2. The room is lost: a new cookie means a fresh, seeded room.
    await context.clearCookies();
    await page.reload();

    // 3. The tour restarts with the notice.
    await expect(step()).toHaveText("Step 1 of 5");
    await expect(notice()).toBeVisible();
    await expect(cards()).toHaveCount(0);

    // 4. Steps 1 to 4 on the new room: step 4 is possessed. The notice goes with the first ring.
    await ring(1);
    await expect(notice()).toHaveCount(0);
    await ring(2);
    await ring(3);
    const c4 = await ring(4);
    await expect(c4).toHaveAttribute("data-decision", "POSSESSED");
    await expect(step()).toHaveText("Step 5 of 5");
  } finally {
    await context.close();
  }
});
