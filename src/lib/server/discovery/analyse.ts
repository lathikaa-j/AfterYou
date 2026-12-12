import "server-only";
import type { AiProvider } from "@/lib/ai/provider";
import { listEvidenceForCurrentUser } from "./persistence";
import { runDiscoveryAgent } from "@/lib/agents/discovery";

export async function analyseOwnedEvidence(evidenceIds: string[], provider: AiProvider, signal?: AbortSignal) {
  if (!evidenceIds.length || evidenceIds.length > 100 || new Set(evidenceIds).size !== evidenceIds.length) throw new Error("Select 1 to 100 distinct evidence items");
  const owned = await listEvidenceForCurrentUser();
  const selected = owned.filter(item => evidenceIds.includes(item.id));
  if (selected.length !== new Set(evidenceIds).size) throw new Error("Evidence is missing or inaccessible");
  return runDiscoveryAgent(selected, provider, signal);
}
