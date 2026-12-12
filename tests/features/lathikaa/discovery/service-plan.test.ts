import { describe, expect, it } from "vitest";
import { planServiceChanges } from "@/lib/server/discovery/service-plan";
import type { DiscoveryFinding } from "@/lib/agents/discovery/prepare";
import type { Service } from "@/lib/contracts";

const finding: DiscoveryFinding = { host: "example.test", relationship: "ACCOUNT", evidenceIds: ["11111111-1111-4111-8111-111111111111"], explanation: "Historical", confidence: "MEDIUM", limitations: "Current status unknown", provenance: "INFERRED" };
const service: Service = { id: "22222222-2222-4222-8222-222222222222", name: "Example.Test", relationship: "ACCOUNT", lastObservedAt: null, evidenceIds: [finding.evidenceIds[0]], isEssential: false, summary: "Historical" };
describe("discovery service write planning", () => {
  it("reuses existing host and evidence references on repeated analysis", () => {
    expect(planServiceChanges([finding], [service])[0]).toMatchObject({ existingId: service.id, evidenceIds: [finding.evidenceIds[0]] });
  });
  it("preserves conflict as unknown", () => {
    expect(planServiceChanges([{ ...finding, relationship: "SUBSCRIPTION" }], [service])[0].relationship).toBe("UNKNOWN");
  });
});
