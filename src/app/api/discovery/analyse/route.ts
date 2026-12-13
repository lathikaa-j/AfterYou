import { NextResponse, type NextRequest } from "next/server";
import { DiscoveryInput, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { listEvidenceForCurrentUser } from "@/lib/server/discovery/persistence";
import { isProductionDiscoveryReady } from "@/lib/server/discovery/discovery-readiness";
import { executeDiscoveryJob, DiscoveryConsentError } from "@/lib/server/discovery/execute";
import { DiscoveryTransactionError } from "@/lib/server/discovery/transactions";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const user = await getVerifiedUser();
  if (!user) return unauthorisedResponse();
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
  let selected;
  try {
    const owned = await listEvidenceForCurrentUser();
    if (parsed.data.evidenceIds.some(id => !owned.some(item => item.id === id))) return failure("NOT_FOUND", "Evidence was not found", 404);
    selected = owned.filter(item => parsed.data.evidenceIds.includes(item.id));
  } catch { return failure("INTERNAL", "Evidence could not be loaded", 503); }
  if (!isProductionDiscoveryReady(user.id)) return failure("INTERNAL", "Discovery analysis is temporarily unavailable", 503);
  try {
    const job = await executeDiscoveryJob(await createSupabaseServerClient(), user.id, selected, request.signal);
    return NextResponse.json(routes.discovery.response.parse({ data: { job }, error: null,
      meta: { requestId: crypto.randomUUID(), simulated: false } }), { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof DiscoveryConsentError) return failure("FORBIDDEN", error.message, 403);
    if (error instanceof DiscoveryTransactionError && error.code === "NOT_FOUND") return failure("NOT_FOUND", error.message, 404);
    if (error instanceof DiscoveryTransactionError && error.code === "CONFLICT") return failure("CONFLICT", error.message, 409);
    return failure("INTERNAL", "Discovery analysis is temporarily unavailable", 503);
  }
}

function failure(code: "VALIDATION" | "NOT_FOUND" | "INTERNAL" | "FORBIDDEN" | "CONFLICT", message: string, status: number) {
  return NextResponse.json({ data: null, error: { code, message }, meta: { requestId: crypto.randomUUID(), simulated: false } }, { status });
}
