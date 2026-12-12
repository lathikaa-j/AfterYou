import { NextResponse, type NextRequest } from "next/server";
import { ImportInput } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { parseEmlFile } from "@/lib/server/discovery/parse-email";
import { parseChromeTakeoutHistory } from "@/lib/server/discovery/parse-history";
import { MAX_EMAIL_BYTES, MAX_HISTORY_BYTES, deduplicateItems } from "@/lib/discovery/import-normalize";

export const runtime = "nodejs";

function errorResponse(message: string, status: number) {
  const requestId = crypto.randomUUID();
  return NextResponse.json({ data: null, error: { code: "VALIDATION", message }, meta: { requestId, simulated: false } }, { status });
}

async function readBounded(request: NextRequest, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Empty upload");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new Error("Upload too large"); }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return new Request(request.url, { method: "POST", headers: request.headers, body: body.buffer }).formData();
}

export async function POST(request: NextRequest) {
  if (!await getVerifiedUser()) return unauthorisedResponse();
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_HISTORY_BYTES + 8192) return errorResponse("File is too large", 413);
  let form: FormData;
  try { form = await readBounded(request, MAX_HISTORY_BYTES + 8192); }
  catch { return errorResponse("Invalid upload", 400); }
  const file = form.get("file");
  const source = form.get("sourceType");
  if (!(file instanceof File) || typeof source !== "string" || (source !== "EMAIL" && source !== "BROWSER")) return errorResponse("Select a supported file source", 400);
  const limit = source === "EMAIL" ? MAX_EMAIL_BYTES : MAX_HISTORY_BYTES;
  if (!file.size || file.size > limit) return errorResponse("File is empty or too large", 413);
  if ((source === "EMAIL" && !file.name.toLowerCase().endsWith(".eml")) || (source === "BROWSER" && !file.name.toLowerCase().endsWith(".json"))) return errorResponse("Unsupported file extension", 400);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const items = source === "EMAIL" ? [await parseEmlFile(bytes)] : parseChromeTakeoutHistory(bytes);
    const result = deduplicateItems(source, items);
    const data = ImportInput.parse({ sourceType: source, items: result.accepted });
    return NextResponse.json({ data, error: null, meta: { requestId: crypto.randomUUID(), simulated: false }, preview: { duplicates: result.duplicates } });
  } catch { return errorResponse("File is malformed or unsupported", 400); }
}
