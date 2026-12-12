import { decideRecommendation } from "@/lib/server/recommendations/decision";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return decideRecommendation(request, await context.params, "approve");
}
