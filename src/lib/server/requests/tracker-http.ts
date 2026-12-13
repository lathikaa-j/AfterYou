import "server-only";
import { errorEnvelope, Id, routes } from "@/lib/contracts";
import { parseRequestPage } from "@/lib/requests/tracker";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { listOwnedRequests, readOwnedRequest } from "./tracker";

const headers = { "Cache-Control": "private, no-store" };
const meta = () => ({ requestId: crypto.randomUUID(), simulated: false });
const errors = {
  400: { code: "VALIDATION", message: "Invalid request pagination or filter." },
  404: { code: "NOT_FOUND", message: "Request not found." },
  503: { code: "INTERNAL", message: "Request history is currently unavailable." },
} as const;

function fail(status: keyof typeof errors) {
  return Response.json(errorEnvelope.parse({ data: null, error: errors[status], meta: meta() }), { headers, status });
}

export async function serveRequestHistory(request: Request, id?: string) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }
    if (id !== undefined) {
      const key = Id.safeParse(id);
      if (!key.success) return fail(404);
      const item = await readOwnedRequest(await createSupabaseServerClient(), user.id, key.data.toLowerCase());
      if (item === null) return fail(404);
      return Response.json(routes.request.response.parse({ data: item, error: null, meta: meta() }), { headers });
    }
    const page = parseRequestPage(new URL(request.url));
    if (!page) return fail(400);
    const items = await listOwnedRequests(await createSupabaseServerClient(), user.id, page);
    return Response.json(routes.requests.response.parse({ data: items, error: null, meta: meta() }), { headers });
  } catch {
    return fail(503);
  }
}
