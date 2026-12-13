import { test, expect } from "@playwright/test";

test("mobile public menu exposes auth and closes with Escape", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Public" });
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(navigation.getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(navigation.getByRole("link", { name: "Get started" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(navigation.getByRole("link", { name: "Log in" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
});
