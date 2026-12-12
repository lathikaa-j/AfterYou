import { NextResponse, type NextRequest } from "next/server";
import { ImportInput } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!await getVerifiedUser()) return unauthorisedResponse();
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
  if (!ImportInput.safeParse(body).success) return failure("VALIDATION", "Invalid import data", 400);
  // Contract requires a persisted shared Job. Do not write evidence and claim 202 before that interface exists.
  return failure("INTERNAL", "Evidence import is temporarily unavailable", 503);
}

function failure(code: "VALIDATION" | "INTERNAL", message: string, status: number) {
  return NextResponse.json({ data: null, error: { code, message }, meta: { requestId: crypto.randomUUID(), simulated: false } }, { status });
}
