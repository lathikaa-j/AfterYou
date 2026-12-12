import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { DecisionInput } from "@/lib/server/recommendations/input";
import { recommendationFailure, recommendationHeaders } from "@/lib/server/recommendations/http";

async function readInput(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const buffer = new Uint8Array(4096);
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

export async function POST(request: Request) {
  try {
    if (!await getVerifiedUser()) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", recommendationHeaders["Cache-Control"]);
      return response;
    }
    const input = await readInput(request).catch(() => null);
    if (!DecisionInput.safeParse(input).success) return recommendationFailure(400, "Select 1 to 10 distinct services.");
    // The shared job RPC cannot complete RECOMMENDATIONS yet. Keep the route closed until atomic writes are reviewed and verified.
    return recommendationFailure(503, "Recommendation generation is unavailable until job persistence is ready.");
  } catch {
    return recommendationFailure(503, "Recommendation generation is temporarily unavailable.");
  }
}
