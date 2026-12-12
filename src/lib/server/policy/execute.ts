import "server-only";
import { AiProviderError } from "@/lib/ai/provider";
import { runPolicyAgent } from "@/lib/agents/policy";
import { getGroqAiProvider } from "@/lib/server/ai/groq";
import { createSupabasePreferencesRepository } from "@/lib/server/preferences/repository";
import { createPreferencesService } from "@/lib/server/preferences/service";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { associatePolicyUrl } from "./association";
import { fetchPolicyDocument } from "./fetch";
import { extractPolicy } from "./extract";
import { preparePolicyOperation } from "./operation";
import { createPolicyTransactions, PolicyTransactionError } from "./transactions";
import type { Evidence, Service } from "@/lib/contracts";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
export class PolicyConsentError extends Error {
  constructor() { super("Enable external AI in privacy preferences before policy analysis."); }
}

async function requireConsent(client: Client, owner: string, signal: AbortSignal) {
  const preferences = await createPreferencesService(createSupabasePreferencesRepository(client, signal), async () => owner).load();
  if (!preferences.allowExternalAi) throw new PolicyConsentError();
}

export async function executePolicyJob(client: Client, owner: string, service: Service, evidence: Evidence[],
  requestedUrl: string, requestSignal: AbortSignal) {
  await requireConsent(client, owner, requestSignal);
  const association = associatePolicyUrl(service, evidence, requestedUrl);
  const { jobId, claimId, bucket } = preparePolicyOperation(owner, service.id, association.url, association.evidenceId);
  const transact = createPolicyTransactions(client, owner);
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(55_000)]);
  if (signal.aborted) throw new PolicyTransactionError("UNAVAILABLE");
  const claimed = await transact({ operation: "claim", jobId, claimId, serviceId: service.id,
    policyUrl: association.url, host: association.host, evidenceId: association.evidenceId, bucket }, signal);
  if (!claimed.claimed) return claimed.job;
  let document;
  let findings;
  try {
    const fetched = await fetchPolicyDocument(association.url, signal);
    document = extractPolicy(fetched);
    await requireConsent(client, owner, signal);
    findings = await runPolicyAgent(document, getGroqAiProvider(), signal);
  } catch (error) {
    const code = error instanceof AiProviderError && error.code === "RATE_LIMIT" ? "RATE_LIMITED" :
      error instanceof AiProviderError ? "AI_UNAVAILABLE" : "INTERNAL";
    return (await transact({ operation: "fail", jobId, claimId, errorCode: code })).job;
  }
  try {
    return (await transact({ operation: "complete", jobId, claimId, document, findings }, signal)).job;
  } catch (error) {
    if (error instanceof PolicyTransactionError && (error.code === "VALIDATION" || error.code === "NOT_FOUND")) {
      return (await transact({ operation: "fail", jobId, claimId, errorCode: "INTERNAL" })).job;
    }
    throw error;
  }
}
