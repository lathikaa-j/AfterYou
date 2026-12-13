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

test("dashboard metric cards fit requested desktop and mobile widths", async ({ page }) => {
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services");
  for (const width of [1440, 1280, 1024, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app");
    const cards = page.locator(".ay-metric-card");
    await expect(cards).toHaveCount(4);
    await expect(cards.first().locator(".ay-metric-value")).toBeVisible();
    const layout = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      labelSize: getComputedStyle(document.querySelector(".ay-metric-label")!).fontSize,
      valueSize: getComputedStyle(document.querySelector(".ay-metric-value")!).fontSize,
    }));
    expect(layout.document, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(layout.viewport);
    expect(layout.labelSize).toBe("14px");
    expect(layout.valueSize).toBe("36px");
  }
});
