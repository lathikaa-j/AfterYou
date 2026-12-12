import "server-only";
import { errorEnvelope } from "@/lib/contracts";

export const recommendationHeaders = { "Cache-Control": "private, no-store" };
export const recommendationMeta = () => ({ requestId: crypto.randomUUID(), simulated: false });

const failureCodes = { 400: "VALIDATION", 404: "NOT_FOUND", 409: "CONFLICT", 503: "INTERNAL" } as const;

export function recommendationFailure(status: keyof typeof failureCodes, message: string) {
  return Response.json(errorEnvelope.parse({
    data: null, error: { code: failureCodes[status], message }, meta: recommendationMeta(),
  }), { status, headers: recommendationHeaders });
}
