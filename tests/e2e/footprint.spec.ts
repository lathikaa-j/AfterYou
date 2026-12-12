import { test, expect } from "@playwright/test";

test("synthetic import, discovery, footprint and service details", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/app/discovery/import");
  await page.getByRole("button", { name: "Use synthetic demo evidence" }).click();
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByRole("status")).toContainText("saved or reused", { timeout: 15000 });
  await page.getByRole("link", { name: "Discovery", exact: true }).click();
  await page.getByRole("button", { name: "Analyze evidence" }).click();
  await expect(page.getByRole("status")).toContainText("Analysis completed", { timeout: 15000 });
  await Promise.all([page.waitForURL("**/app/footprint"), page.getByRole("link", { name: "View digital footprint graph" }).click()]);
  await expect(page.getByRole("heading", { name: "Digital footprint" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Service list" })).toBeVisible();
  await page.getByRole("button", { name: /Northstar Careers - ACCOUNT/ }).click();
  await expect(page.getByRole("complementary", { name: "Service details" })).toContainText("Northstar Careers");
  await page.getByRole("textbox", { name: "Privacy policy URL" }).fill("https://example.com/privacy");
  await page.getByRole("button", { name: "Analyze policy" }).click();
  await expect(page.getByRole("region", { name: "Policy intelligence" })).toContainText("we keep account records for 30 days", { timeout: 15000 });
  await expect(page.getByRole("region", { name: "Policy intelligence" })).toContainText("Synthetic privacy policy passage");
});
