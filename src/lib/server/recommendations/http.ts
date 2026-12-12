import "server-only";
import { errorEnvelope } from "@/lib/contracts";

export const recommendationHeaders = { "Cache-Control": "private, no-store" };
export const recommendationMeta = () => ({ requestId: crypto.randomUUID(), simulated: false });

export function recommendationFailure(status: 400 | 503, message: string) {
  return Response.json(errorEnvelope.parse({
    data: null, error: { code: status === 400 ? "VALIDATION" : "INTERNAL", message }, meta: recommendationMeta(),
  }), { status, headers: recommendationHeaders });
}
