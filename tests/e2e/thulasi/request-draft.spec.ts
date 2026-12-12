import { expect, test } from "@playwright/test";

test("reviews, edits, saves, reloads and copies a synthetic approved request", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => { document.documentElement.dataset.copiedDraft = value; } },
      configurable: true,
    });
    const fetchNormally = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (typeof input === "string" && input.endsWith("/draft") && init?.method === "PATCH" &&
          !sessionStorage.getItem("synthetic-test-save-interrupted")) {
        sessionStorage.setItem("synthetic-test-save-interrupted", "true");
        return Promise.reject(new Error("Synthetic network interruption"));
      }
      return fetchNormally(input, init);
    };
  });
  const externalActions: string[] = [];
  page.on("request", request => {
    if (/\/api\/requests\/[^/]+\/(?:execute|responses)$/.test(request.url())) externalActions.push(request.url());
  });

  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/recommendations");
  const card = page.getByRole("article").filter({ hasText: "Northstar Careers" });
  await card.getByRole("button", { name: "Approve", exact: true }).click();
  await card.getByRole("button", { name: "Confirm approval" }).click();
  await card.getByRole("link", { name: "Review prepared request" }).click();
  await expect(page.getByRole("heading", { name: "Privacy request draft" })).toBeVisible();
  await expect(page.getByText("PREPARED / NOT SENT")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Northstar Careers" })).toBeVisible();
  await expect(page.getByLabel("Subject")).toHaveValue("Personal data erasure request");
  const form = page.getByRole("form", { name: "Request draft" });

  const body = "Please explain what data may be retained before processing this erasure request.";
  await page.getByLabel("Subject").fill("Review my erasure request");
  await page.getByLabel("Body").fill(body);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("alert")).toContainText("Your edits are still here");
  await expect(page.getByLabel("Body")).toHaveValue(body);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Draft saved.");
  await page.reload();
  await expect(page.getByLabel("Subject")).toHaveValue("Review my erasure request");
  await expect(page.getByLabel("Body")).toHaveValue(body);
  await page.getByRole("button", { name: "Copy draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Draft copied.");
  await expect(page.locator("html")).toHaveAttribute("data-copied-draft", "Subject: Review my erasure request\n\n" + body);

  const remoteSave = await page.evaluate(async () => {
    const response = await fetch("/api" + location.pathname + "/draft", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: "Newer version", body: "Saved elsewhere.", expectedVersion: 1 }),
    });
    return response.status;
  });
  expect(remoteSave).toBe(200);
  await page.getByLabel("Body").fill("Keep this local edit.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("alert")).toContainText("newer draft");
  await page.getByRole("button", { name: "Review saved version" }).click();
  await expect(page.getByText("Saved elsewhere.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Body")).toHaveValue("Keep this local edit.");
  await page.getByRole("button", { name: "Keep my edits" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Draft saved.");
  expect(externalActions).toEqual([]);
});
