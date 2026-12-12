import { expect, test } from "@playwright/test";

test("synthetic recommendations can be generated and reviewed without an execution action", async ({ page }) => {
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/recommendations");
  await expect(page.getByText("Synthetic demo", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Juniper Market" }).check();
  await page.getByRole("button", { name: "Generate demo recommendations" }).click();
  await expect(page.getByText("Recommendation run completed.")).toBeVisible({ timeout: 15000 });
  const card = page.getByRole("article").filter({ hasText: "Juniper Market" });
  await expect(card).toContainText("Proposed for review");
  await expect(card).toContainText("provider retention uncertain");
  await expect(page.getByRole("button", { name: /approve|execute|submit request/i })).toHaveCount(0);
});
