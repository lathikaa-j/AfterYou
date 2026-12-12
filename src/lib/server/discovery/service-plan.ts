import type { Service } from "@/lib/contracts";
import type { DiscoveryFinding } from "@/lib/agents/discovery/prepare";

export type ServicePlan = { existingId: string | null; name: string; relationship: Service["relationship"]; evidenceIds: string[]; summary: string };

export function planServiceChanges(findings: DiscoveryFinding[], existing: Service[]): ServicePlan[] {
  const byName = new Map(existing.map(service => [service.name.trim().toLowerCase(), service]));
  return findings.map(finding => {
    const current = byName.get(finding.host.toLowerCase());
    const relationship = current && current.relationship !== "UNKNOWN" && current.relationship !== finding.relationship ? "UNKNOWN" : finding.relationship;
    return { existingId: current?.id || null, name: finding.host, relationship, evidenceIds: [...new Set([...(current?.evidenceIds || []), ...finding.evidenceIds])], summary: finding.limitations };
  });
}
