import { describe, expect, it, vi } from "vitest";
import type { Evidence, Service } from "@/lib/contracts";
import { associatePolicyUrl, PolicyAssociationError } from "@/lib/server/policy/association";
import { preparePolicyOperation, POLICY_FRESHNESS_MS } from "@/lib/server/policy/operation";
vi.mock("server-only", () => ({}));

const id = "11111111-1111-4111-8111-111111111111";
const service: Service = { id, name: "Unverified display name", relationship: "GUEST", lastObservedAt: null,
  evidenceIds: [id], isEssential: false, summary: "" };
const browser: Evidence = { id, sourceType: "BROWSER", sourceLabel: "example.com", observedAt: "2026-12-12T00:00:00.000Z",
  capturedAt: "2026-12-12T00:00:00.000Z", excerpt: "Browser visit to example.com. Account status unknown.", synthetic: false };

describe("policy association", () => {
  it("accepts an exact linked browser host without using service.name", () => {
    expect(associatePolicyUrl(service, [browser], "https://example.com/privacy")).toMatchObject({ host: "example.com", evidenceId: id });
  });
  it("rejects sender domains, manual labels, synthetic and unlinked browser records", () => {
    for (const item of [{ ...browser, sourceType: "EMAIL" as const }, { ...browser, sourceType: "MANUAL" as const },
      { ...browser, synthetic: true }, { ...browser, id: "22222222-2222-4222-8222-222222222222" }]) {
      expect(() => associatePolicyUrl(service, [item], "https://example.com/privacy")).toThrow(PolicyAssociationError);
    }
  });
  it("rejects an unrelated policy host", () => expect(() => associatePolicyUrl(service, [browser], "https://other.com/privacy")).toThrow(PolicyAssociationError));
  it("rejects ambiguous linked hosts", () => {
    const second = { ...browser, id: "22222222-2222-4222-8222-222222222222", sourceLabel: "other.com",
      excerpt: "Browser visit to other.com. Account status unknown." };
    expect(() => associatePolicyUrl({ ...service, evidenceIds: [id, second.id] }, [browser, second], "https://example.com/privacy"))
      .toThrow(PolicyAssociationError);
  });
});

describe("policy operation identity", () => {
  it("reuses the same daily operation and rotates after the freshness bucket", () => {
    const a = preparePolicyOperation(id, id, "https://example.com/privacy", id, new Date("2026-12-12T12:00:00Z"));
    const b = preparePolicyOperation(id, id, "https://example.com/privacy", id, new Date("2026-12-12T23:00:00Z"));
    const c = preparePolicyOperation(id, id, "https://example.com/privacy", id, new Date("2026-12-13T00:00:00Z"));
    expect(a.jobId).toBe(b.jobId);
    expect(a.claimId).not.toBe(b.claimId);
    expect(a.jobId).not.toBe(c.jobId);
    expect(POLICY_FRESHNESS_MS).toBe(86_400_000);
  });
});
