import type { Evidence, Service } from "@/lib/contracts";
import { validatePolicyUrl } from "./fetch";

export class PolicyAssociationError extends Error {
  constructor(public readonly code: "UNAVAILABLE" | "AMBIGUOUS" | "MISMATCH") {
    super("A verified service-associated policy host is unavailable.");
  }
}

/** Browser import records a visited hostname. Sender domains and manual labels do not establish a visited host. */
export function associatePolicyUrl(service: Service, ownedEvidence: Evidence[], input: string): { url: string; host: string; evidenceId: string } {
  const url = validatePolicyUrl(input);
  if (url.port) throw new PolicyAssociationError("MISMATCH");
  const linked = new Set(service.evidenceIds);
  const observations = ownedEvidence.filter(item => linked.has(item.id) && item.sourceType === "BROWSER" && !item.synthetic &&
    /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(item.sourceLabel) &&
    item.excerpt === `Browser visit to ${item.sourceLabel}. Account status unknown.`);
  const hosts = new Set(observations.map(item => item.sourceLabel.toLowerCase()));
  if (hosts.size === 0) throw new PolicyAssociationError("UNAVAILABLE");
  if (hosts.size !== 1) throw new PolicyAssociationError("AMBIGUOUS");
  const host = [...hosts][0];
  if (host !== url.hostname.toLowerCase().replace(/\.$/, "")) throw new PolicyAssociationError("MISMATCH");
  const evidenceId = observations.find(item => item.sourceLabel.toLowerCase() === host)?.id;
  if (!evidenceId) throw new PolicyAssociationError("UNAVAILABLE");
  return { url: url.toString(), host, evidenceId };
}
