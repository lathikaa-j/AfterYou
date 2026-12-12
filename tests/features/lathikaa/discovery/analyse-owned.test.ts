import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/discovery/persistence", () => ({ listEvidenceForCurrentUser: vi.fn() }));
import { listEvidenceForCurrentUser } from "@/lib/server/discovery/persistence";
import { analyseOwnedEvidence } from "@/lib/server/discovery/analyse";
import { MockAiProvider } from "@/lib/ai/provider";

const evidence = { id: "11111111-1111-4111-8111-111111111111", sourceType: "BROWSER" as const, sourceLabel: "example.test", observedAt: "2026-12-12T00:00:00Z", capturedAt: "2026-12-12T00:00:00Z", excerpt: "Visit", synthetic: true };
beforeEach(() => vi.clearAllMocks());

describe("owner-scoped discovery selection", () => {
  it("rejects an inaccessible evidence ID before invoking AI", async () => {
    vi.mocked(listEvidenceForCurrentUser).mockResolvedValueOnce([evidence]);
    const provider = { generate: vi.fn() };
    await expect(analyseOwnedEvidence(["22222222-2222-4222-8222-222222222222"], provider)).rejects.toThrow("missing or inaccessible");
    expect(provider.generate).not.toHaveBeenCalled();
  });
  it("analyzes only a verified owner's selected evidence", async () => {
    vi.mocked(listEvidenceForCurrentUser).mockResolvedValueOnce([evidence]);
    const result = await analyseOwnedEvidence([evidence.id], new MockAiProvider({ candidates: [{ host: "example.test", relationship: "GUEST", evidenceAliases: ["e1"], explanation: "Visit", confidence: "LOW" }] }));
    expect(result[0]).toMatchObject({ relationship: "GUEST", evidenceIds: [evidence.id] });
  });
});
