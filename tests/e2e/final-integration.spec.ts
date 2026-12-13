import { test, expect } from "@playwright/test";

test("synthetic evidence reaches the tracker and dashboard through a reported submission", async ({ page, baseURL }) => {
  test.setTimeout(100000);
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  const outbound: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).origin !== origin) outbound.push(request.url());
  });
  const localTime = () => page.evaluate(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, -1));
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/app/discovery/import");
  const serviceName = "Cobalt Privacy Demo";
  await page.getByLabel("Service or source label").fill(serviceName);
  await page.getByLabel("Date observed").fill("2026-12-12T12:00");
  await page.getByLabel("Your note").fill("Synthetic evidence from a user-declared account interaction.");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const imported = page.waitForResponse(response => new URL(response.url()).pathname === "/api/discovery/import" && response.status() === 202);
  await page.getByRole("button", { name: "Confirm import" }).click();
  const receipt = await (await imported).json();
  expect(receipt.meta.simulated).toBe(true);
  const evidenceId: string = receipt.data.evidence[0].id;
  await expect(page.getByRole("status")).toContainText("saved or reused", { timeout: 15000 });
  await page.goto("/app/discovery");
  await page.getByRole("button", { name: "Analyze evidence" }).click();
  await expect(page.getByRole("status")).toContainText("Analysis completed", { timeout: 15000 });

  await page.goto("/recommendations");
  await expect(page.getByText("Synthetic demo", { exact: true })).toBeVisible({ timeout: 15000 });
  await page.getByRole("checkbox", { name: serviceName }).check();
  await page.getByRole("button", { name: "Generate demo recommendations" }).click();
  const card = page.getByRole("article").filter({ hasText: serviceName });
  await expect(card.getByRole("button", { name: "Approve", exact: true })).toBeVisible({ timeout: 15000 });
  await card.getByText("Supporting evidence (1)", { exact: true }).click();
  await expect(card.getByText(evidenceId)).toBeVisible();
  await card.getByRole("button", { name: "Approve", exact: true }).click();
  await card.getByRole("button", { name: "Confirm approval" }).click();
  await card.getByRole("link", { name: "Review prepared request" }).click();
  await expect(page.getByRole("heading", { name: "Privacy request draft" })).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Save draft" }).click();
  const handoff = page.getByRole("region", { name: "Manual handoff" });
  await handoff.getByRole("checkbox").check();
  await handoff.getByRole("button", { name: "Confirm manual handoff" }).click();
  await expect(handoff.getByRole("status")).toContainText("remains unsent");
  await expect(page.getByText("PREPARED / NOT SENT")).toBeVisible();

  const monitoring = page.getByRole("region", { name: "Submission and company responses" });
  await monitoring.getByLabel("Actual submission time").fill(await localTime());
  await monitoring.getByRole("checkbox", { name: "I submitted this request myself." }).check();
  await monitoring.getByRole("button", { name: "Record submission" }).click();
  await expect(monitoring.getByText("USER-REPORTED / UNVERIFIED", { exact: true })).toBeVisible();
  await monitoring.getByLabel("Response received time").fill(await localTime());
  await monitoring.getByLabel("Company response text").fill("We received your request.");
  await monitoring.getByRole("button", { name: "Preview response" }).click();
  await monitoring.getByRole("button", { name: "Confirm and save response" }).click();
  await expect(monitoring.getByRole("heading", { name: "Acknowledgement" })).toBeVisible();
  await page.getByRole("link", { name: "Back to request tracker" }).click();
  await expect(page.getByRole("heading", { name: "Privacy request tracker" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("article").filter({ hasText: serviceName })).toContainText("Acknowledged");

  await page.goto("/app");
  await expect(page.getByText("Synthetic demo data", { exact: true })).toBeVisible({ timeout: 15000 });
  const open = page.getByRole("heading", { name: "Open requests" }).locator("..");
  const confirmed = page.getByRole("heading", { name: "Company confirmed requests (unverified)" }).locator("..");
  await expect(open.locator("p")).toHaveText("1");
  await expect(confirmed.locator("p")).toHaveText("0");
  expect(outbound).toEqual([]);
});
