import type { AiProvider } from "@/lib/ai/provider";
import { buildDiscoveryPrompt } from "./prompt";
import { DiscoveryOutput, prepareEvidence, type DiscoveryFinding, type PreparedEvidence } from "./prepare";

function allowedRelationship(value: DiscoveryFinding["relationship"], records: PreparedEvidence[]) {
  if (value === "GUEST") return records.some(e => e.category === "VISIT");
  if (value === "ACCOUNT") return records.some(e => e.category === "REGISTRATION" || e.category === "VERIFICATION");
  if (value === "SUBSCRIPTION") return records.some(e => e.category === "SUBSCRIPTION");
  if (value === "OAUTH") return records.some(e => e.category === "OAUTH");
  return true;
}

export async function runDiscoveryAgent(evidence: unknown, provider: AiProvider, signal?: AbortSignal): Promise<DiscoveryFinding[]> {
  const prepared = prepareEvidence(evidence);
  if (!prepared.length) return [];
  const output = DiscoveryOutput.parse(await provider.generate({ task: "reasoning", prompt: buildDiscoveryPrompt(prepared), schema: DiscoveryOutput, timeoutMs: 30000, signal }));
  const byAlias = new Map(prepared.map(item => [item.alias, item]));
  const merged = new Map<string, DiscoveryFinding>();
  for (const candidate of output.candidates) {
    const records = candidate.evidenceAliases.map(alias => byAlias.get(alias));
    if (!records.length || records.some(item => !item || item.host !== candidate.host) || !prepared.some(item => item.host === candidate.host)) throw new Error("Ungrounded discovery output");
    const grounded: PreparedEvidence[] = [];
    for (const record of records) {
      if (!record) throw new Error("Ungrounded discovery output");
      grounded.push(record);
    }
    const relationship = allowedRelationship(candidate.relationship, grounded) ? candidate.relationship : "UNKNOWN";
    const existing = merged.get(candidate.host);
    const evidenceIds = [...new Set([...(existing?.evidenceIds || []), ...grounded.flatMap(item => item.ids)])];
    const conflicting = existing && existing.relationship !== relationship;
    merged.set(candidate.host, { host: candidate.host, relationship: conflicting ? "UNKNOWN" : relationship, evidenceIds, explanation: conflicting ? "Conflicting relationship evidence; review required." : `Possible ${relationship.toLowerCase()} relationship based on ${grounded.length} evidence item(s).`, confidence: conflicting || relationship === "UNKNOWN" ? "LOW" : candidate.confidence === "HIGH" ? "MEDIUM" : candidate.confidence, limitations: "Evidence is historical or user supplied; current account status and retention are unverified.", provenance: grounded.every(item => item.sourceType === "MANUAL") ? "DECLARED" : relationship === "UNKNOWN" ? "UNKNOWN" : "INFERRED" });
  }
  return [...merged.values()];
}
