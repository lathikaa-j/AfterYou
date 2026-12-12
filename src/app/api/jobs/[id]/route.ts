import { errorEnvelope, Id, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { createJobRepository } from "@/lib/server/jobs/repository";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const meta = { requestId: crypto.randomUUID(), simulated: false };

  function failure(code: "VALIDATION" | "NOT_FOUND" | "INTERNAL", message: string, status: number) {
    return Response.json(errorEnvelope.parse({ data: null, error: { code, message }, meta }), { status, headers });
  }

  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }
    const id = Id.safeParse((await params).id);
    if (!id.success) return failure("VALIDATION", "Invalid job ID.", 400);

    const repository = createJobRepository(await createSupabaseServerClient(), user.id);
    const job = await repository.getJob(id.data);
    if (!job) return failure("NOT_FOUND", "Job was not found.", 404);
    return Response.json(routes.job.response.parse({ data: job, error: null, meta }), { headers });
  } catch {
    return failure("INTERNAL", "Job storage is temporarily unavailable.", 500);
  }
}
