import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prepareImport } from "@/lib/server/discovery/import-identity";
import { isProductionEvidenceImportReady } from "@/lib/server/discovery/import-readiness";
import { POST } from "@/app/api/discovery/import/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), persist: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/discovery/import-transaction", () => ({ importOwnedEvidence: mocks.persist,
  ImportTransactionError: class ImportTransactionError extends Error {} }));
const owner = crypto.randomUUID();
const other = crypto.randomUUID();
const first = { sourceLabel: " example.test ", observedAt: "2026-12-12T05:30:00+05:30", excerpt: "Browser visit to example.test. Account status unknown." };
const second = { sourceLabel: "other.test", observedAt: "2026-12-12T00:00:01Z", excerpt: "Browser visit to other.test. Account status unknown." };
const input = { sourceType: "BROWSER" as const, items: [first, second] };
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/discovery/import", { method: "POST", body: JSON.stringify(body) }));

describe("production import identity and readiness", () => {
  it("is stable under normalization, order, and same-request duplicates", () => {
    const a = prepareImport(owner, input);
    const b = prepareImport(owner, { sourceType: "BROWSER", items: [second, first, first] });
    expect(a.jobId).toBe(b.jobId);
    expect(b.duplicateCount).toBe(1);
    expect(a.items).toHaveLength(2);
  });
  it("separates owners and meaningful observations", () => {
    const a = prepareImport(owner, input).jobId;
    expect(prepareImport(other, input).jobId).not.toBe(a);
    expect(prepareImport(owner, { sourceType: "BROWSER", items: [{ ...first, observedAt: "2026-12-13T00:00:00Z" }, second] }).jobId).not.toBe(a);
  });
  it("authenticates, revalidates, and keeps production writes disabled", async () => {
    mocks.auth.mockResolvedValueOnce(null).mockResolvedValue({ id: owner });
    expect((await post(input)).status).toBe(401);
    expect((await post({ sourceType: "BROWSER", items: [{ ...first, observedAt: "invalid" }] })).status).toBe(400);
    expect((await post({ sourceType: "BROWSER", items: [{ ...first, excerpt: "https://example.test/private?token=secret" }] })).status).toBe(400);
    expect((await post(input)).status).toBe(503);
    expect(isProductionEvidenceImportReady(owner)).toBe(false);
    expect(mocks.persist).not.toHaveBeenCalled();
  });
});
