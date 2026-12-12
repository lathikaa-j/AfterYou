import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeDiscoveryJob, DiscoveryConsentError } from "@/lib/server/discovery/execute";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import type { Evidence } from "@/lib/contracts";

const mocks = vi.hoisted(() => ({ load: vi.fn(), transact: vi.fn(), provider: vi.fn(), agent: vi.fn(), services: vi.fn(), fingerprints: vi.fn(), client: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));
vi.mock("@/lib/server/preferences/repository", () => ({ createSupabasePreferencesRepository: () => ({}) }));
vi.mock("@/lib/server/preferences/service", () => ({ createPreferencesService: () => ({ load: mocks.load }) }));
vi.mock("@/lib/server/discovery/transactions", () => ({ createDiscoveryTransactions: () => mocks.transact,
  DiscoveryTransactionError: class DiscoveryTransactionError extends Error {} }));
vi.mock("@/lib/server/ai/groq", () => ({ getGroqAiProvider: mocks.provider }));
vi.mock("@/lib/agents/discovery", () => ({ runDiscoveryAgent: mocks.agent }));
vi.mock("@/lib/server/discovery/persistence", () => ({ listServicesForCurrentUser: mocks.services, loadSelectedEvidenceFingerprintsForCurrentUser: mocks.fingerprints }));
const owner = crypto.randomUUID();
const evidence: Evidence = { id: crypto.randomUUID(), sourceType: "BROWSER", sourceLabel: "example.test",
  observedAt: "2026-12-12T00:00:00Z", capturedAt: "2026-12-12T00:01:00Z",
  excerpt: "Browser visit to example.test. Account status unknown.", synthetic: false };
const job = { id: crypto.randomUUID(), type: "DISCOVERY", status: "SUCCEEDED" };

beforeEach(() => { vi.resetAllMocks(); mocks.client.mockResolvedValue({}); mocks.load.mockResolvedValue({ allowExternalAi: false }); mocks.fingerprints.mockResolvedValue([{ id: evidence.id, fingerprint: "a".repeat(64) }]); });

describe("Discovery consent and job reuse", () => {
  it("does not claim or invoke Groq without external AI consent", async () => {
    await expect(executeDiscoveryJob(await createSupabaseServerClient(), owner, [evidence], new AbortController().signal))
      .rejects.toBeInstanceOf(DiscoveryConsentError);
    expect(mocks.transact).not.toHaveBeenCalled();
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("reuses a completed job without another provider call", async () => {
    mocks.load.mockResolvedValue({ allowExternalAi: true });
    mocks.transact.mockResolvedValue({ claimed: false, job });
    await expect(executeDiscoveryJob(await createSupabaseServerClient(), owner, [evidence], new AbortController().signal)).resolves.toBe(job);
    expect(mocks.provider).not.toHaveBeenCalled();
    expect(mocks.agent).not.toHaveBeenCalled();
  });
  it("claims before invoking the shared provider and completes with grounded findings", async () => {
    mocks.load.mockResolvedValue({ allowExternalAi: true });
    mocks.transact.mockResolvedValueOnce({ claimed: true, job: { ...job, status: "RUNNING" } }).mockResolvedValueOnce({ claimed: false, job });
    mocks.provider.mockReturnValue({});
    mocks.agent.mockResolvedValue([{ host: "example.test", relationship: "GUEST", evidenceIds: [evidence.id],
      explanation: "Possible visit", confidence: "LOW", limitations: "Unverified", provenance: "INFERRED" }]);
    mocks.services.mockResolvedValue([]);
    await executeDiscoveryJob(await createSupabaseServerClient(), owner, [evidence], new AbortController().signal);
    expect(mocks.transact.mock.calls[0][0]).toMatchObject({ operation: "claim", evidence: [{ id: evidence.id, fingerprint: "a".repeat(64) }] });
    expect(mocks.provider).toHaveBeenCalledOnce();
    expect(mocks.transact.mock.calls[1][0]).toMatchObject({ operation: "complete", findings: [{ name: "example.test", evidenceIds: [evidence.id] }] });
  });
});
