import "server-only";
import { generateDecisionDrafts } from "@/lib/agents/decision";
import { AiProviderError } from "@/lib/ai/provider";
import { getGroqAiProvider } from "@/lib/server/ai/groq";
import { createJobRepository } from "@/lib/server/jobs/repository";
import { createSupabasePreferencesRepository } from "@/lib/server/preferences/repository";
import { createPreferencesService } from "@/lib/server/preferences/service";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { DecisionInput } from "./input";
import { createRecommendationRepository, RecommendationStorageError } from "./repository";

/** Invoked by the future recommendation job runner after it claims an owned shared job. */
export async function generateOwnedRecommendationDrafts(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>, verifiedOwner: string, jobId: string, input: unknown, signal?: AbortSignal,
) {
  const { serviceIds } = DecisionInput.parse(input);
  if (signal?.aborted) throw new AiProviderError("CANCELLED", "Decision cancelled.");
  const job = await createJobRepository(client, verifiedOwner).getJob(jobId);
  if (job?.type !== "RECOMMENDATIONS" || job.status !== "RUNNING") throw new RecommendationStorageError("UNAVAILABLE");
  const context = await createRecommendationRepository(client, verifiedOwner).loadContext(serviceIds);
  const preferences = await createPreferencesService(createSupabasePreferencesRepository(client), async () => verifiedOwner).load();
  return generateDecisionDrafts({ owner: verifiedOwner, context, preferences, getProvider: getGroqAiProvider, signal });
}
