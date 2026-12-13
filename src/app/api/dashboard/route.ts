import { errorEnvelope, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { aggregateDashboard } from "@/lib/server/dashboard/aggregate";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  const meta = { requestId: crypto.randomUUID(), simulated: false };
  try {
    const user = await getVerifiedUser();
    if (!user) { const response = unauthorisedResponse(); response.headers.set("Cache-Control", headers["Cache-Control"]); return response; }
    const summary = await aggregateDashboard(await createSupabaseServerClient(), user.id);
    return Response.json(routes.dashboard.response.parse({ data: summary.data, error: null, meta }), { headers });
  } catch {
    return Response.json(errorEnvelope.parse({ data: null, error: { code: "INTERNAL", message: "Dashboard is temporarily unavailable." }, meta }), { status: 503, headers });
  }
}
