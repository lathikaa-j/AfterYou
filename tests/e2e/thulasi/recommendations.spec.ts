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
  await expect(card.getByRole("button", { name: "Approve", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: /execute|submit request/i })).toHaveCount(0);
});

test("records only confirmed synthetic approvals and rejections", async ({ page }) => {
  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/recommendations");

  const decisions: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && /\/(approve|reject)$/.test(request.url())) decisions.push(request.url());
  });
  const northstar = page.getByRole("article").filter({ hasText: "Northstar Careers" });
  await expect(northstar).toContainText("retention is unverified");
  await northstar.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(northstar.getByRole("button", { name: "Confirm approval" })).toBeFocused();
  await northstar.getByRole("button", { name: "Cancel" }).click();
  await expect(northstar).toContainText("Proposed for review");
  expect(decisions).toHaveLength(0);
  await northstar.getByRole("button", { name: "Approve", exact: true }).click();
  await northstar.getByRole("button", { name: "Confirm approval" }).click();
  await expect(northstar.getByRole("status")).toContainText("Prepared request reference");
  await expect(northstar.getByRole("button", { name: "Reject" })).toHaveCount(0);

  const bank = page.getByRole("article").filter({ hasText: "Harbor Bank" });
  await expect(bank.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  await bank.getByRole("button", { name: "Reject", exact: true }).click();
  await bank.getByRole("button", { name: "Confirm rejection" }).click();
  await expect(bank.getByRole("status")).toContainText("Rejected. No request created.");
  expect(decisions).toHaveLength(2);
});
