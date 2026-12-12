import { contractRequest } from "@/lib/client/api";
import { errorEnvelope, routes } from "@/lib/contracts";

export function listRecommendations(cursor?: string) {
  const query = new URLSearchParams({ limit: "20" });
  if (cursor) query.set("cursor", cursor);
  return contractRequest("recommendations", { path: `${routes.recommendations.path}?${query}` });
}

export async function startRecommendations(serviceIds: string[], jobId: string) {
  const response = await fetch(routes.generate.path, {
    method: routes.generate.method,
    headers: { "Content-Type": "application/json", "Idempotency-Key": jobId },
    body: JSON.stringify(routes.generate.request.parse({ serviceIds })),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const failure = errorEnvelope.safeParse(data);
    throw new Error(failure.success ? failure.data.error.message : "The recommendation run could not be started.");
  }
  return routes.generate.response.parse(data).data;
}
export const readRecommendationJob = (id: string) => contractRequest("job", { path: routes.job.path.replace(":id", encodeURIComponent(id)) });

export function submitRecommendationDecision(id: string, decision: "approve" | "reject") {
  return contractRequest(decision, {
    path: routes[decision].path.replace(":id", encodeURIComponent(id)),
    body: {},
  });
}
