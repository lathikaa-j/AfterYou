import { contractRequest } from "@/lib/client/api";
import { routes } from "@/lib/contracts";

export function listRecommendations(cursor?: string) {
  const query = new URLSearchParams({ limit: "20" });
  if (cursor) query.set("cursor", cursor);
  return contractRequest("recommendations", { path: `${routes.recommendations.path}?${query}` });
}

export const startRecommendations = (serviceIds: string[]) => contractRequest("generate", { body: { serviceIds } });
export const readRecommendationJob = (id: string) => contractRequest("job", { path: routes.job.path.replace(":id", encodeURIComponent(id)) });
