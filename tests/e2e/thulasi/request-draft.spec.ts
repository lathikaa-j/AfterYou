import { expect, test } from "@playwright/test";

test("approves, edits, copies and confirms a synthetic manual handoff", async ({ page, baseURL }) => {
  test.setTimeout(60000);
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
      if (typeof input === "string" && input.endsWith("/execute") && init?.method === "POST" &&
          !sessionStorage.getItem("synthetic-test-handoff-interrupted")) {
        sessionStorage.setItem("synthetic-test-handoff-interrupted", "true");
        return fetchNormally(input, init).then(() => { throw new Error("Synthetic handoff response lost"); });
      }
      return fetchNormally(input, init);
    };
  });
  const handoffs: string[] = [];
  const deliveries: string[] = [];
  const localOrigin = new URL(baseURL ?? "http://localhost:3000").origin;
  page.on("request", request => {
    if (/\/api\/requests\/[^/]+\/execute$/.test(request.url())) handoffs.push(request.url());
    if (/\/api\/requests\/[^/]+\/responses$/.test(request.url()) || new URL(request.url()).origin !== localOrigin) {
      deliveries.push(request.url());
    }
  });

  await page.goto("/mock-smoke");
  await expect(page.getByRole("status")).toContainText("synthetic services", { timeout: 15000 });
  await page.goto("/recommendations");
  const card = page.getByRole("article").filter({ hasText: "Northstar Careers" });
  await card.getByRole("button", { name: "Approve", exact: true }).click();
  await card.getByRole("button", { name: "Confirm approval" }).click();
  await card.getByRole("link", { name: "Review prepared request" }).click();
  await expect(page.getByRole("heading", { name: "Privacy request draft" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("PREPARED / NOT SENT")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Northstar Careers" })).toBeVisible();
  await expect(page.getByLabel("Subject")).toHaveValue("Personal data erasure request");
  const form = page.getByRole("form", { name: "Request draft" });
  const handoff = page.getByRole("region", { name: "Manual handoff" });
  await expect(handoff.getByRole("button", { name: "Confirm manual handoff" })).toBeDisabled();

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
  await expect(handoff.getByRole("status")).toHaveText("Draft copied. Request remains unsent.");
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
  await expect(handoff.getByText(/unsaved edits/)).toBeVisible();
  await expect(handoff.getByRole("button", { name: "Confirm manual handoff" })).toBeDisabled();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("alert")).toContainText("newer draft");
  await page.getByRole("button", { name: "Review saved version" }).click();
  await expect(page.getByText("Saved elsewhere.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Body")).toHaveValue("Keep this local edit.");
  await page.getByRole("button", { name: "Keep my edits" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Draft saved.");
  await expect(handoff.locator("a")).toHaveCount(0);
  await handoff.getByRole("button", { name: "Copy draft" }).click();
  await expect(handoff.getByRole("status")).toContainText("Draft copied");
  expect(handoffs).toEqual([]);
  await handoff.getByRole("checkbox", { name: /reviewed the saved draft/ }).check();
  expect(handoffs).toEqual([]);
  await handoff.getByRole("button", { name: "Confirm manual handoff" }).click();
  await expect(handoff.getByRole("alert")).toContainText("could not be confirmed");
  await page.reload();
  await expect(page.getByText("PREPARED / NOT SENT")).toBeVisible();
  await expect(handoff.getByRole("checkbox", { name: /reviewed the saved draft/ })).toBeVisible();
  expect(handoffs).toHaveLength(1);
  await handoff.getByRole("checkbox", { name: /reviewed the saved draft/ }).check();
  await handoff.getByRole("button", { name: "Confirm manual handoff" }).click();
  await expect(handoff.getByRole("status")).toHaveText("Synthetic handoff recorded. Request remains unsent.");
  expect(handoffs).toHaveLength(2);
  const receipt = await page.evaluate(async () => {
    const response = await fetch("/api" + location.pathname);
    return (await response.json()).data;
  });
  expect(receipt).toMatchObject({ status: "PREPARED", submittedAt: null });
  expect(receipt.timeline).toHaveLength(2);
  expect(receipt.timeline.every((event: { simulated: boolean }) => event.simulated)).toBe(true);
  expect(deliveries).toEqual([]);
});
