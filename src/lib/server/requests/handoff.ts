import "server-only";
import { errorEnvelope, Id, PrivacyRequest, routes } from "@/lib/contracts";
import { HandoffInput, isHandoffReceipt, readHandoffVersion } from "@/lib/requests/handoff";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { readBoundedJson } from "@/lib/server/http/read-json";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const meta = () => ({ requestId: crypto.randomUUID(), simulated: false });
const failures = {
  400: { code: "VALIDATION", message: "A valid handoff and reviewed draft version are required." },
  403: { code: "FORBIDDEN", message: "This action is blocked for a protected or essential service." },
  404: { code: "NOT_FOUND", message: "No approved prepared request was found." },
  409: { code: "CONFLICT", message: "The reviewed draft or handoff record changed. Review the saved version again." },
  422: { code: "VALIDATION", message: "Only manual handoff is available." },
  503: { code: "INTERNAL", message: "Handoff recording is currently unavailable." },
} as const;
const failure = (status: keyof typeof failures) => Response.json(errorEnvelope.parse({
  data: null, error: failures[status], meta: meta(),
}), { status, headers });
const ownedReceipt = PrivacyRequest.extend({ owner: Id });

export function areRequestHandoffsEnabled() {
  return process.env.AFTERYOU_ENABLE_REQUEST_HANDOFF === "true";
}

export async function recordRequestHandoff(request: Request, id: string) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }
    if (!Id.safeParse(id).success) return failure(404);
    const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (mediaType !== "application/json" || request.headers.get("Sec-Fetch-Site") === "cross-site") return failure(400);
    const input = HandoffInput.safeParse(await readBoundedJson(request, 2048).catch(() => null));
    if (!input.success) return failure(400);
    if (input.data.channel !== "USER_HANDOFF") return failure(422);
    const draftVersion = readHandoffVersion(request.headers.get("If-Match"));
    if (draftVersion === null) return failure(400);
    if (!areRequestHandoffsEnabled()) return failure(503);

    const requestId = id.toLowerCase();
    const { idempotencyKey } = input.data;
    const client = await createSupabaseServerClient();
    const { data, error } = await client.rpc("record_my_request_handoff", {
      p_id: requestId, p_draft_version: draftVersion, p_key: idempotencyKey,
    });
    if (error?.code === "PT403") return failure(403);
    if (error?.code === "PT404") return failure(404);
    if (error?.code === "PT409") return failure(409);
    if (error?.code === "22023") return failure(400);
    if (error) return failure(503);
    const parsed = ownedReceipt.safeParse(data);
    if (!parsed.success || parsed.data.owner !== user.id || !isHandoffReceipt(parsed.data, requestId, idempotencyKey, false)) {
      return failure(503);
    }
    return Response.json(routes.execute.response.parse({ data: PrivacyRequest.parse(parsed.data), error: null, meta: meta() }), { headers });
  } catch {
    return failure(503);
  }
}
