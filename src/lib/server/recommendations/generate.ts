import "server-only";
import { generateDecisionDrafts } from "@/lib/agents/decision";
import { AiProviderError } from "@/lib/ai/provider";
import { getGroqAiProvider } from "@/lib/server/ai/groq";
import { createSupabasePreferencesRepository } from "@/lib/server/preferences/repository";
import { createPreferencesService } from "@/lib/server/preferences/service";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { createRecommendationRepository } from "./repository";
import { createRecommendationTransactions } from "./transactions";

/** Only a held claim can load the job's durable selection and enter decision generation. */
export async function generateOwnedRecommendationDrafts(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>, verifiedOwner: string, jobId: string, claimId: string, signal?: AbortSignal,
) {
  if (signal?.aborted) throw new AiProviderError("CANCELLED", "Decision cancelled.");
  const { serviceIds } = await createRecommendationTransactions(client, verifiedOwner)({ operation: "check", jobId, claimId }, signal);
  const context = await createRecommendationRepository(client, verifiedOwner).loadContext(serviceIds, signal);
  const preferences = await createPreferencesService(createSupabasePreferencesRepository(client, signal), async () => verifiedOwner).load();
  return generateDecisionDrafts({ owner: verifiedOwner, context, preferences, getProvider: getGroqAiProvider, signal });
}
