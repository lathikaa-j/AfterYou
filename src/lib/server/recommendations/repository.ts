import "server-only";
import { z } from "zod";
import { DecisionContext } from "@/lib/agents/decision";
import { Id, Recommendation } from "@/lib/contracts";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const recommendations = z.array(Recommendation.extend({ owner: Id })).max(101);

export class RecommendationStorageError extends Error {
  constructor(public readonly code: "UNAVAILABLE" | "NOT_FOUND") {
    super(code === "NOT_FOUND" ? "Selected services were not found." : "Recommendations are temporarily unavailable.");
    this.name = "RecommendationStorageError";
  }
}

export function createRecommendationRepository(client: Client, owner: string) {
  return {
    async list(limit: number, after: string | null) {
      const response = await client.rpc("read_my_recommendations", { p_limit: limit, p_after: after });
      const parsed = recommendations.safeParse(response.data);
      if (response.error || !parsed.success || parsed.data.length > limit + 1 ||
          parsed.data.some((row, index) => row.owner !== owner || row.id <= (parsed.data[index - 1]?.id ?? after ?? ""))) {
        throw new RecommendationStorageError("UNAVAILABLE");
      }
      const items = parsed.data.slice(0, limit).map(row => Recommendation.parse(row));
      const tail = items.at(-1);
      const hasMore = parsed.data.length > limit && tail !== undefined;
      return { items, page: { limit, hasMore, cursor: hasMore ? Buffer.from(tail.id).toString("base64url") : null } };
    },
    async loadContext(serviceIds: string[], signal?: AbortSignal) {
      const request = client.rpc("read_my_decision_context", { p_services: serviceIds });
      const response = await (signal ? request.abortSignal(signal) : request);
      const parsed = DecisionContext.safeParse(response.data);
      if (response.error || !parsed.success || parsed.data.some(service => service.owner !== owner || !serviceIds.includes(service.id)) ||
          new Set(parsed.data.map(service => service.id)).size !== parsed.data.length) {
        throw new RecommendationStorageError("UNAVAILABLE");
      }
      if (parsed.data.length !== serviceIds.length) throw new RecommendationStorageError("NOT_FOUND");
      return parsed.data;
    },
  };
}
