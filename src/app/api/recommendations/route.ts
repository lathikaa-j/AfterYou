import { Id, Page, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { recommendationFailure, recommendationHeaders, recommendationMeta } from "@/lib/server/recommendations/http";
import { createRecommendationRepository } from "@/lib/server/recommendations/repository";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

function parsePage(url: URL) {
  const limits = url.searchParams.getAll("limit");
  const cursors = url.searchParams.getAll("cursor");
  if (limits.length > 1 || cursors.length > 1) return null;
  const [rawLimit] = limits;
  const [cursor] = cursors;
  if (rawLimit !== undefined && !/^[1-9]\d{0,2}$/.test(rawLimit)) return null;
  const limit = Page.shape.limit.safeParse(rawLimit === undefined ? undefined : Number(rawLimit));
  if (!limit.success) return null;
  if (cursor === undefined) return { limit: limit.data, after: null };
  if (!/^[A-Za-z0-9_-]{48}$/.test(cursor)) return null;
  const after = Buffer.from(cursor, "base64url").toString("utf8");
  if (!Id.safeParse(after).success || Buffer.from(after.toLowerCase()).toString("base64url") !== cursor) return null;
  return { limit: limit.data, after };
}

export async function GET(request: Request) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", recommendationHeaders["Cache-Control"]);
      return response;
    }
    const page = parsePage(new URL(request.url));
    if (!page) return recommendationFailure(400, "Invalid recommendation pagination.");
    const data = await createRecommendationRepository(await createSupabaseServerClient(), user.id).list(page.limit, page.after);
    return Response.json(routes.recommendations.response.parse({ data, error: null, meta: recommendationMeta() }),
      { headers: recommendationHeaders });
  } catch {
    return recommendationFailure(503, "Recommendations are temporarily unavailable.");
  }
}
