import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/discovery/analyse/route";
import { prepareDiscoveryOperation } from "@/lib/server/discovery/operation";
import { isProductionDiscoveryReady } from "@/lib/server/discovery/discovery-readiness";
import type { Evidence } from "@/lib/contracts";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), evidence: vi.fn(), execute: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({ getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }) }));
vi.mock("@/lib/server/discovery/persistence", () => ({ listEvidenceForCurrentUser: mocks.evidence }));
vi.mock("@/lib/server/discovery/execute", () => ({ executeDiscoveryJob: mocks.execute,
  DiscoveryConsentError: class DiscoveryConsentError extends Error {} }));
const owner = crypto.randomUUID();
const id = crypto.randomUUID();
const record: Evidence = { id, sourceType: "BROWSER", sourceLabel: "example.test", observedAt: "2026-12-12T00:00:00Z",
  capturedAt: "2026-12-12T01:00:00Z", excerpt: "Browser visit to example.test. Account status unknown.", synthetic: false };
const post = (ids: string[]) => POST(new NextRequest("http://localhost/api/discovery/analyse", {
  method: "POST", body: JSON.stringify({ evidenceIds: ids }),
}));

describe("guarded Discovery integration", () => {
  it("binds owner and exact evidence content, independent of selection order", () => {
    const second = { ...record, id: crypto.randomUUID() };
    const a = prepareDiscoveryOperation(owner, [record, second]);
    expect(prepareDiscoveryOperation(owner, [second, record]).jobId).toBe(a.jobId);
    expect(prepareDiscoveryOperation(crypto.randomUUID(), [record]).jobId).not.toBe(a.jobId);
    expect(prepareDiscoveryOperation(owner, [{ ...record, excerpt: "Changed" }, second]).jobId).not.toBe(a.jobId);
  });
  it("rejects unauthenticated and unowned selections before AI", async () => {
    mocks.auth.mockResolvedValueOnce(null).mockResolvedValue({ id: owner });
    mocks.evidence.mockResolvedValue([record]);
    expect((await post([id])).status).toBe(401);
    expect((await post([crypto.randomUUID()])).status).toBe(404);
    expect((await post([id, id])).status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("keeps production disabled even for valid owned evidence", async () => {
    mocks.auth.mockResolvedValue({ id: owner });
    mocks.evidence.mockResolvedValue([record]);
    expect((await post([id])).status).toBe(503);
    expect(isProductionDiscoveryReady(owner)).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
