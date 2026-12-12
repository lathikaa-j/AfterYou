import "server-only";
import { randomUUID } from "node:crypto";
import { AiProviderError } from "@/lib/ai/provider";
import { Id } from "@/lib/contracts";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { generateOwnedRecommendationDrafts } from "./generate";
import { DecisionInput } from "./input";
import { createRecommendationTransactions, RecommendationTransactionError } from "./transactions";

export async function executeRecommendationJob(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>, owner: string, id: string, input: unknown, requestSignal: AbortSignal,
) {
  const jobId = Id.parse(id).toLowerCase();
  const { serviceIds } = DecisionInput.parse(input);
  const claimId = randomUUID();
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(25_000)]);
  if (signal.aborted) throw new RecommendationTransactionError("UNAVAILABLE");
  const transact = createRecommendationTransactions(client, owner);
  const claim = await transact({ operation: "claim", jobId, claimId, serviceIds }, signal);
  if (!claim.claimed) return claim.job;

  const fail = (error: unknown) => transact({ operation: "fail", jobId, claimId,
    errorCode: error instanceof AiProviderError ? error.code === "RATE_LIMIT" ? "RATE_LIMITED" : "AI_UNAVAILABLE" : "INTERNAL",
  });
  let drafts;
  try {
    drafts = await generateOwnedRecommendationDrafts(client, owner, jobId, claimId, signal);
    if (signal.aborted) throw new RecommendationTransactionError("UNAVAILABLE");
  } catch (error) {
    return (await fail(error)).job;
  }

  try {
    return (await transact({ operation: "complete", jobId, claimId, drafts }, signal)).job;
  } catch (error) {
    if (error instanceof RecommendationTransactionError && error.code === "VALIDATION") return (await fail(error)).job;
    // An unavailable response can follow a commit. Reconcile through the same job ID on retry.
    throw error;
  }
}
