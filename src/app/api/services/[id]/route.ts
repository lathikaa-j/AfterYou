import { errorEnvelope, Id, routes } from "@/lib/contracts";
import { AuthenticationError, unauthorisedResponse } from "@/lib/server/auth";
import { listServicesForCurrentUser } from "@/lib/server/discovery/persistence";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const meta = { requestId: crypto.randomUUID(), simulated: false };
  const { id } = await context.params;
  const parsed = Id.safeParse(id);
  if (!parsed.success) return Response.json(errorEnvelope.parse({ data: null,
    error: { code: "VALIDATION", message: "Invalid service ID." }, meta }), { status: 400, headers });
  try {
    const services = await listServicesForCurrentUser();
    const service = services.find(item => item.id.toLowerCase() === parsed.data.toLowerCase());
    if (!service) return Response.json(errorEnvelope.parse({ data: null,
      error: { code: "NOT_FOUND", message: "Service was not found." }, meta }), { status: 404, headers });
    return Response.json(routes.service.response.parse({ data: service, error: null, meta }), { headers });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      const response = unauthorisedResponse(); response.headers.set("Cache-Control", headers["Cache-Control"]); return response;
    }
    return Response.json(errorEnvelope.parse({ data: null,
      error: { code: "INTERNAL", message: "Service is temporarily unavailable." }, meta }), { status: 500, headers });
  }
}
