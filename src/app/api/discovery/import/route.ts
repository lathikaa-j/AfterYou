import { NextResponse, type NextRequest } from "next/server";
import { ImportInput, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { normalizeImportItem } from "@/lib/discovery/import-normalize";
import { isProductionEvidenceImportReady } from "@/lib/server/discovery/import-readiness";
import { isSafeImport } from "@/lib/server/discovery/import-validation";
import { importOwnedEvidence, ImportTransactionError } from "@/lib/server/discovery/import-transaction";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const user = await getVerifiedUser();
  if (!user) return unauthorisedResponse();
  const size = Number(request.headers.get("content-length") || 0);
  if (size > 2 * 1024 * 1024) return failure("VALIDATION", "Import is too large", 413);
  let body: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error("Empty request");
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 2 * 1024 * 1024) { await reader.cancel(); return failure("VALIDATION", "Import is too large", 413); }
      chunks.push(value);
    }
    const buffer = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer));
  }
  catch { return failure("VALIDATION", "Invalid JSON", 400); }
  const parsed = ImportInput.safeParse(body);
  if (!parsed.success) return failure("VALIDATION", "Invalid import data", 400);
  let normalized;
  try {
    normalized = ImportInput.parse({ sourceType: parsed.data.sourceType, items: parsed.data.items.map(normalizeImportItem) });
  } catch { return failure("VALIDATION", "Invalid import data", 400); }
  if (!isSafeImport(normalized)) return failure("VALIDATION", "Unsupported evidence summary", 400);
  if (!isProductionEvidenceImportReady(user.id)) return failure("INTERNAL", "Evidence import is temporarily unavailable", 503);
  try {
    const { result } = await importOwnedEvidence(await createSupabaseServerClient(), user.id, normalized, request.signal);
    return NextResponse.json(routes.import.response.parse({ data: result, error: null,
      meta: { requestId: crypto.randomUUID(), simulated: false } }), { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ImportTransactionError && error.code === "VALIDATION") return failure("VALIDATION", error.message, 400);
    if (error instanceof ImportTransactionError && error.code === "CONFLICT") return failure("CONFLICT", error.message, 409);
    return failure("INTERNAL", "Evidence import is temporarily unavailable", 503);
  }
}

function failure(code: "VALIDATION" | "INTERNAL" | "CONFLICT", message: string, status: number) {
  return NextResponse.json({ data: null, error: { code, message }, meta: { requestId: crypto.randomUUID(), simulated: false } }, { status });
}
