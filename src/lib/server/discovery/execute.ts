import "server-only";
import { AiProviderError } from "@/lib/ai/provider";
import { runDiscoveryAgent } from "@/lib/agents/discovery";
import { getGroqAiProvider } from "@/lib/server/ai/groq";
import { createSupabasePreferencesRepository } from "@/lib/server/preferences/repository";
import { createPreferencesService } from "@/lib/server/preferences/service";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import type { Evidence } from "@/lib/contracts";
import { listServicesForCurrentUser, loadSelectedEvidenceFingerprintsForCurrentUser } from "./persistence";
import { prepareDiscoveryOperation } from "./operation";
import { planServiceChanges } from "./service-plan";
import { createDiscoveryTransactions, DiscoveryTransactionError } from "./transactions";

export class DiscoveryConsentError extends Error {
  constructor() { super("Enable external AI in privacy preferences before Discovery analysis."); }
}

export async function executeDiscoveryJob(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>, owner: string, selected: Evidence[], requestSignal: AbortSignal,
) {
  const preferences = await createPreferencesService(createSupabasePreferencesRepository(client, requestSignal), async () => owner).load();
  if (!preferences.allowExternalAi) throw new DiscoveryConsentError();
  const { jobId, claimId, selected: snapshot } = prepareDiscoveryOperation(owner, selected);
  const transact = createDiscoveryTransactions(client, owner);
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(35_000)]);
  if (signal.aborted) throw new DiscoveryTransactionError("UNAVAILABLE");
  const fingerprints = await loadSelectedEvidenceFingerprintsForCurrentUser(snapshot);
  const claim = await transact({ operation: "claim", jobId, claimId, evidence: fingerprints }, signal);
  if (!claim.claimed) return claim.job;
  let plans;
  try {
    const findings = await runDiscoveryAgent(snapshot, getGroqAiProvider(), signal);
    const existing = await listServicesForCurrentUser();
    const planned = planServiceChanges(findings, existing);
    plans = planned.map((plan, index) => ({ name: plan.name, relationship: plan.relationship,
      evidenceIds: findings[index].evidenceIds, summary: plan.summary, confidence: findings[index].confidence }));
    if (signal.aborted) throw new DiscoveryTransactionError("UNAVAILABLE");
  } catch (error) {
    const code = error instanceof AiProviderError && error.code === "RATE_LIMIT" ? "RATE_LIMITED" :
      error instanceof AiProviderError ? "AI_UNAVAILABLE" : "INTERNAL";
    return (await transact({ operation: "fail", jobId, claimId, errorCode: code })).job;
  }
  try {
    return (await transact({ operation: "complete", jobId, claimId, findings: plans }, signal)).job;
  } catch (error) {
    if (error instanceof DiscoveryTransactionError && (error.code === "VALIDATION" || error.code === "NOT_FOUND")) {
      return (await transact({ operation: "fail", jobId, claimId, errorCode: "INTERNAL" })).job;
    }
    // A timeout may follow a committed transaction; the stable ID reconciles retry.
    throw error;
  }
}
