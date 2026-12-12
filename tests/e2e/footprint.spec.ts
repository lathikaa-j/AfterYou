import { test, expect } from "@playwright/test";

test("synthetic import, discovery, footprint and service details", async ({ page }) => {
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/app/discovery/import");
  await page.getByRole("button", { name: "Use synthetic demo evidence" }).click();
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByRole("status")).toContainText("saved or reused", { timeout: 15000 });
  await page.getByRole("link", { name: "Discovery", exact: true }).click();
  await page.getByRole("button", { name: "Analyze evidence" }).click();
  await expect(page.getByRole("status")).toContainText("Analysis completed", { timeout: 15000 });
  await page.getByRole("link", { name: "View digital footprint graph" }).click();
  await expect(page.getByRole("heading", { name: "Digital footprint" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Service list" })).toBeVisible();
  await page.getByRole("button", { name: /Northstar Careers - ACCOUNT/ }).click();
  await expect(page.getByRole("complementary", { name: "Service details" })).toContainText("Northstar Careers");
});
