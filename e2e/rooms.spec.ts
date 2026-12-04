import { expect, test, type Page } from "@playwright/test";

// Every visitor gets a private exchange: two browser contexts (two visitors with their own cookies) never see each
// other's calls. Sandbox mode, rules provider.
test.setTimeout(10_000);

async function viewAs(page: Page, label: string) {
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption({ label });
  await expect(page.getByRole("combobox", { name: "Viewing as" }).locator("option:checked")).toHaveText(label);
}

test("a call rung by visitor A does not show up on visitor B's Line", async ({ browser }) => {
  const a = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const b = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const room = async (c: typeof a) => (await c.cookies()).find((k) => k.name === "seance_room");
  try {
    // A rings attack step 1 (Ben asks FinOps). Viewing as FinOps, A's feed holds Ben's call.
    const pa = await a.newPage();
    await pa.goto("/calls");
    await pa.getByTestId("attack-1").click();
    await expect(pa.getByTestId("call-card")).toHaveCount(1);
    await expect(pa.getByTestId("call-card").first()).toHaveAttribute("data-decision", "NOT_ANSWERABLE");
    await viewAs(pa, "FinOps");
    await expect(pa.getByTestId("call-card")).toHaveCount(1);
    expect(await room(a)).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

    // B, a second visitor: the switchboard is quiet, even viewing as FinOps, who would see every call to FinOps.
    const pb = await b.newPage();
    await pb.goto("/calls");
    await expect(pb.getByText("The switchboard is quiet.")).toBeVisible();
    await expect(pb.getByTestId("guided-step")).toHaveText("Step 1 of 5");
    await viewAs(pb, "FinOps");
    await expect(pb.getByText("The switchboard is quiet.")).toBeVisible();
    await expect(pb.getByTestId("call-card")).toHaveCount(0);
    expect((await room(b))?.value).toBeDefined();
    expect((await room(a))?.value).not.toBe((await room(b))?.value);
  } finally {
    await a.close();
    await b.close();
  }
});
