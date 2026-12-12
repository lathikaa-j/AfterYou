import "server-only";
import { errorEnvelope } from "@/lib/contracts";

export const recommendationHeaders = { "Cache-Control": "private, no-store" };
export const recommendationMeta = () => ({ requestId: crypto.randomUUID(), simulated: false });

export async function readRecommendationJson(request: Request, maxBytes: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const buffer = new Uint8Array(maxBytes);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > buffer.byteLength) {
        await reader.cancel();
        throw new Error("Body too large");
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length)));
  } finally {
    reader.releaseLock();
  }
}

const failureCodes = { 400: "VALIDATION", 404: "NOT_FOUND", 409: "CONFLICT", 503: "INTERNAL" } as const;

export function recommendationFailure(status: keyof typeof failureCodes, message: string) {
  return Response.json(errorEnvelope.parse({
    data: null, error: { code: failureCodes[status], message }, meta: recommendationMeta(),
  }), { status, headers: recommendationHeaders });
}
