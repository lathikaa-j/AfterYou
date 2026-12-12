import { NextResponse, type NextRequest } from "next/server";
import { DiscoveryInput } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { listEvidenceForCurrentUser } from "@/lib/server/discovery/persistence";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  if (!await getVerifiedUser()) return unauthorisedResponse();
  let raw: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error("Empty body");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16384) { await reader.cancel(); return failure("VALIDATION", "Request is too large", 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  }
  catch { return failure("VALIDATION", "Invalid JSON", 400); }
  const parsed = DiscoveryInput.safeParse(raw);
  if (!parsed.success || parsed.data.evidenceIds.length > 100 || new Set(parsed.data.evidenceIds).size !== parsed.data.evidenceIds.length) return failure("VALIDATION", "Select 1 to 100 distinct evidence items", 400);
  try {
    const owned = await listEvidenceForCurrentUser();
    if (parsed.data.evidenceIds.some(id => !owned.some(item => item.id === id))) return failure("NOT_FOUND", "Evidence was not found", 404);
  } catch { return failure("INTERNAL", "Evidence could not be loaded", 503); }
  // Shared persisted Job writer is absent. Do not invoke AI or persist services before it exists.
  return failure("INTERNAL", "Discovery analysis is temporarily unavailable", 503);
}

function failure(code: "VALIDATION" | "NOT_FOUND" | "INTERNAL", message: string, status: number) {
  return NextResponse.json({ data: null, error: { code, message }, meta: { requestId: crypto.randomUUID(), simulated: false } }, { status });
}
