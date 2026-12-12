import { Evidence, Relationship } from "@/lib/contracts";
import { z } from "zod";

export const MAX_DISCOVERY_EVIDENCE = 100;
const blockedHosts = new Set(["gmail.com", "outlook.com", "sendgrid.net", "mailchimp.com", "stripe.com", "paypal.com"]);
const hostPattern = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;
export type PreparedEvidence = { alias: string; ids: string[]; host: string; sourceType: Evidence["sourceType"]; category: "REGISTRATION" | "SUBSCRIPTION" | "VERIFICATION" | "RECEIPT" | "OAUTH" | "VISIT" | "DECLARATION" | "UNKNOWN"; observedAt: string };

export function prepareEvidence(input: unknown): PreparedEvidence[] {
  const parsed = z.array(Evidence).max(MAX_DISCOVERY_EVIDENCE).parse(input);
  const seen = new Set<string>();
  const exact = new Map<string, PreparedEvidence>();
  const result: PreparedEvidence[] = [];
  for (const item of parsed) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const first = item.sourceLabel.trim().split(/\s+/)[0].toLowerCase().replace(/\.$/, "");
    if (first.length > 253 || !hostPattern.test(first) || blockedHosts.has(first)) continue;
    const label = item.sourceLabel.toLowerCase();
    const category: PreparedEvidence["category"] = item.sourceType === "BROWSER" ? "VISIT" : item.sourceType === "MANUAL" ? "DECLARATION" : /oauth|authorization/.test(label) ? "OAUTH" : /subscri/.test(label) ? "SUBSCRIPTION" : /registration|welcome/.test(label) ? "REGISTRATION" : /verif/.test(label) ? "VERIFICATION" : /receipt/.test(label) ? "RECEIPT" : "UNKNOWN";
    const key = JSON.stringify([first, item.sourceType, category, item.observedAt, item.excerpt]);
    const duplicate = exact.get(key);
    if (duplicate) { duplicate.ids.push(item.id); continue; }
    const prepared: PreparedEvidence = { alias: `e${result.length + 1}`, ids: [item.id], host: first, sourceType: item.sourceType, category, observedAt: item.observedAt };
    exact.set(key, prepared);
    result.push(prepared);
  }
  return result;
}

export const DiscoveryCandidate = z.object({ host: z.string(), relationship: Relationship, evidenceAliases: z.array(z.string()).min(1).max(MAX_DISCOVERY_EVIDENCE), explanation: z.string().min(1).max(500), confidence: z.enum(["LOW", "MEDIUM", "HIGH"]) });
export const DiscoveryOutput = z.object({ candidates: z.array(DiscoveryCandidate).max(MAX_DISCOVERY_EVIDENCE) });
export type DiscoveryFinding = { host: string; relationship: z.infer<typeof Relationship>; evidenceIds: string[]; explanation: string; confidence: "LOW" | "MEDIUM" | "HIGH"; limitations: string; provenance: "OBSERVED" | "DECLARED" | "INFERRED" | "UNKNOWN" };
