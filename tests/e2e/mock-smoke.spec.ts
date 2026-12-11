import { test, expect } from "@playwright/test";
test("browser starts synthetic mock before dashboard request", async ({ page }) => {
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await expect(page.getByRole("status")).toContainText("synthetic.user@example.invalid");
});
