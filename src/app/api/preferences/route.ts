import { errorEnvelope, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { createSupabasePreferencesRepository } from "@/lib/server/preferences/repository";
import { createPreferencesService, PreferencesError } from "@/lib/server/preferences/service";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request?: Request) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }

    const repository = createSupabasePreferencesRepository(await createSupabaseServerClient());
    const service = createPreferencesService(repository, async () => user.id);
    const meta = { requestId: crypto.randomUUID(), simulated: false };
    if (!request) {
      return Response.json(routes.preferences.response.parse({
        data: await service.load(), error: null, meta,
      }), { headers });
    }

    const body: unknown = await request.json().catch(() => {
      throw new PreferencesError("VALIDATION", "A valid JSON body is required.");
    });
    return Response.json(routes.updatePreferences.response.parse({
      data: await service.update(body), error: null, meta,
    }), { headers });
  } catch (error) {
    const code = error instanceof PreferencesError ? error.code : "INTERNAL";
    const status = code === "VALIDATION" ? 400 : code === "UNAUTHORISED" ? 401 : 500;
    const message = code === "UNAUTHORISED" ? "Authentication required" :
      code === "VALIDATION" && error instanceof PreferencesError ? error.message :
        "Privacy preferences are temporarily unavailable.";
    return Response.json(errorEnvelope.parse({
      data: null, error: { code, message }, meta: { requestId: crypto.randomUUID(), simulated: false },
    }), { status, headers });
  }
}

export function GET() {
  return handle();
}

export function PATCH(request: Request) {
  return handle(request);
}
