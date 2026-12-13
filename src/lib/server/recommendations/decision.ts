import "server-only";
import { DecisionInput, DecisionResult, Id, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { requireRequestWriteProof } from "@/lib/server/requests/write-proof";
import { areRecommendationDecisionsEnabled } from "./config";
import { readRecommendationJson, recommendationFailure, recommendationHeaders, recommendationMeta } from "./http";

const decisionInput = DecisionInput.strict().refine(
  ({ reason }) => reason === undefined || !/[\u0000\uD800-\uDFFF]/u.test(reason),
);
const ownedResult = DecisionResult.extend({ owner: Id });
const unavailable = () => recommendationFailure(503, "Recommendation decisions are temporarily unavailable.");

export async function decideRecommendation(
  request: Request,
  { id }: { id: string },
  action: "approve" | "reject",
) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", recommendationHeaders["Cache-Control"]);
      return response;
    }
    if (!areRecommendationDecisionsEnabled()) return unavailable();
    const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (!Id.safeParse(id).success || mediaType !== "application/json" || request.headers.get("Sec-Fetch-Site") === "cross-site") {
      return recommendationFailure(400, "Invalid recommendation decision.");
    }
    const input = decisionInput.safeParse(await readRecommendationJson(request, 16_384).catch(() => null));
    if (!input.success) return recommendationFailure(400, "Invalid recommendation decision.");

    const recommendationId = id.toLowerCase();
    const status = action === "approve" ? "APPROVED" : "REJECTED";
    const client = await createSupabaseServerClient();
    const proof = requireRequestWriteProof(user.id, {
      operation: "decide", id: recommendationId, decision: status, reason: input.data.reason ?? null,
    });
    const { data, error } = await client.rpc("mutate_my_request_with_proof", proof);
    if (error?.code === "PT404") return recommendationFailure(404, "Recommendation not found.");
    if (error?.code === "PT409") return recommendationFailure(409, "This decision cannot be recorded. Refresh the recommendation to check its status.");
    if (error) return unavailable();
    const result = ownedResult.safeParse(data);
    if (!result.success || result.data.owner !== user.id || result.data.recommendation.id !== recommendationId ||
        result.data.recommendation.status !== status || !result.data.recommendation.decidedAt ||
        (result.data.requestId !== null) !== (status === "APPROVED")) return unavailable();

    const decision = DecisionResult.parse(result.data);
    return Response.json(routes[action].response.parse({ data: decision, error: null, meta: recommendationMeta() }),
      { headers: recommendationHeaders });
  } catch {
    return unavailable();
  }
}
