import { test, expect } from "@playwright/test";

test("synthetic dashboard follows evidence and discovery", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/app");
  await expect(page.getByText("Synthetic demo data")).toBeVisible();
  const before = Number(await page.getByText("Discovered services").locator("..").locator("p").textContent());
  await page.goto("/app/discovery/import");
  await page.getByRole("button", { name: "Use synthetic demo evidence" }).click();
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByRole("status")).toContainText("saved or reused", { timeout: 15000 });
  await page.goto("/app/discovery");
  await page.getByRole("button", { name: "Analyze evidence" }).click();
  await expect(page.getByRole("status")).toContainText("Analysis completed", { timeout: 15000 });
  await page.goto("/app");
  await expect(page.getByText("Synthetic demo data")).toBeVisible();
  const after = Number(await page.getByText("Discovered services").locator("..").locator("p").textContent());
  expect(after).toBeGreaterThanOrEqual(before);
});
