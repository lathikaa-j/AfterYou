import { Id, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { isRecommendationGenerationEnabled } from "@/lib/server/recommendations/config";
import { executeRecommendationJob } from "@/lib/server/recommendations/execute";
import { DecisionInput } from "@/lib/server/recommendations/input";
import { readRecommendationJson, recommendationFailure, recommendationHeaders, recommendationMeta } from "@/lib/server/recommendations/http";
import { RecommendationTransactionError } from "@/lib/server/recommendations/transactions";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

export const maxDuration = 40;

export async function POST(request: Request) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", recommendationHeaders["Cache-Control"]);
      return response;
    }
    const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (mediaType !== "application/json" || request.headers.get("Sec-Fetch-Site") === "cross-site") {
      return recommendationFailure(400, "Send a same-site JSON recommendation request.");
    }
    const input = DecisionInput.safeParse(await readRecommendationJson(request, 4096).catch(() => null));
    if (!input.success) return recommendationFailure(400, "Select 1 to 10 distinct services.");
    if (!isRecommendationGenerationEnabled()) return recommendationFailure(503, "Recommendation generation is unavailable until job persistence is ready.");
    const jobId = Id.safeParse(request.headers.get("Idempotency-Key"));
    if (!jobId.success) return recommendationFailure(400, "Supply a UUID in Idempotency-Key and reuse it for retries.");
    const job = await executeRecommendationJob(await createSupabaseServerClient(), user.id, jobId.data, input.data, request.signal);
    return Response.json(routes.generate.response.parse({ data: { job }, error: null, meta: recommendationMeta() }),
      { status: 202, headers: recommendationHeaders });
  } catch (error) {
    if (error instanceof RecommendationTransactionError) {
      const status = error.code === "VALIDATION" ? 400 : error.code === "NOT_FOUND" ? 404 : error.code === "CONFLICT" ? 409 : 503;
      return recommendationFailure(status, error.message);
    }
    return recommendationFailure(503, "Recommendation generation is temporarily unavailable.");
  }
}
