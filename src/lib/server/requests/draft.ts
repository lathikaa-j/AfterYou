import "server-only";
import { errorEnvelope, Id } from "@/lib/contracts";
import { RequestDraft, RequestDraftResponse, SaveRequestDraft } from "@/lib/requests/draft-contract";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { readBoundedJson } from "@/lib/server/http/read-json";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { requireRequestWriteProof } from "@/lib/server/requests/write-proof";

const headers = { "Cache-Control": "private, no-store" };
const meta = () => ({ requestId: crypto.randomUUID(), simulated: false });
const failures = {
  400: { code: "VALIDATION", message: "Enter a valid subject and body." },
  404: { code: "NOT_FOUND", message: "No approved prepared request was found." },
  409: { code: "CONFLICT", message: "The draft changed in another session." },
  503: { code: "INTERNAL", message: "Request draft storage is currently unavailable." },
} as const;
const failure = (status: keyof typeof failures) => Response.json(errorEnvelope.parse({
  data: null, error: failures[status], meta: meta(),
}), { status, headers });
const ownedDraft = RequestDraft.extend({ owner: Id });

export function areRequestDraftWritesEnabled() {
  return process.env.AFTERYOU_ENABLE_REQUEST_DRAFT_WRITES === "true";
}

export async function serveRequestDraft(request: Request, id: string, edit = false) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }
    if (!Id.safeParse(id).success) return failure(404);
    const requestId = id.toLowerCase();
    let input: SaveRequestDraft | undefined;
    if (edit) {
      if (!areRequestDraftWritesEnabled()) return failure(503);
      const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
      if (mediaType !== "application/json" || request.headers.get("Sec-Fetch-Site") === "cross-site") return failure(400);
      const parsed = SaveRequestDraft.safeParse(await readBoundedJson(request, 40_000).catch(() => null));
      if (!parsed.success) return failure(400);
      input = parsed.data;
    }
    const client = await createSupabaseServerClient();
    const { data, error } = input
      ? await client.rpc("mutate_my_request_with_proof",
        requireRequestWriteProof(user.id, { operation: "save-draft", id: requestId, ...input }))
      : await client.rpc("read_my_request_draft", { p_id: requestId });
    if (error?.code === "PT404") return failure(404);
    if (error?.code === "PT409") return failure(409);
    if (error?.code === "22023" || error?.code === "23514") return failure(400);
    if (error) return failure(503);
    if (!input && data === null) return failure(404);

    const result = ownedDraft.safeParse(data);
    if (!result.success || result.data.owner !== user.id || result.data.approval.requestId !== requestId) return failure(503);
    const { approval, draft } = result.data;
    if (input && (!draft || draft.subject !== input.subject || draft.body !== input.body)) return failure(503);
    return Response.json(RequestDraftResponse.parse({ data: { approval, draft }, error: null, meta: meta() }), { headers });
  } catch {
    return failure(503);
  }
}
