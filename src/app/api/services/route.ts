import { errorEnvelope, Id, Page, routes } from "@/lib/contracts";
import { AuthenticationError, unauthorisedResponse } from "@/lib/server/auth";
import { listServicesForCurrentUser } from "@/lib/server/discovery/persistence";

const headers = { "Cache-Control": "private, no-store" };

function parsePage(url: URL) {
  const limits = url.searchParams.getAll("limit");
  const cursors = url.searchParams.getAll("cursor");
  if (limits.length > 1 || cursors.length > 1) return null;
  const limitText = limits[0];
  if (limitText !== undefined && !/^[1-9]\d{0,2}$/.test(limitText)) return null;
  const limit = Page.shape.limit.safeParse(limitText === undefined ? undefined : Number(limitText));
  if (!limit.success) return null;
  const cursor = cursors[0];
  if (cursor === undefined) return { limit: limit.data, after: "" };
  if (!/^[A-Za-z0-9_-]{48}$/.test(cursor)) return null;
  const after = Buffer.from(cursor, "base64url").toString("utf8");
  if (!Id.safeParse(after).success || Buffer.from(after.toLowerCase()).toString("base64url") !== cursor) return null;
  return { limit: limit.data, after };
}

export async function GET(request: Request) {
  const meta = { requestId: crypto.randomUUID(), simulated: false };
  try {
    const page = parsePage(new URL(request.url));
    if (!page) {
      return Response.json(errorEnvelope.parse({
        data: null, error: { code: "VALIDATION", message: "Invalid service pagination." }, meta,
      }), { status: 400, headers });
    }
    // This shared helper verifies the user and scopes its database reads to that owner.
    const services = await listServicesForCurrentUser();
    const key = (id: string) => id.toLowerCase();
    const remaining = services.filter(service => key(service.id) > page.after)
      .sort((a, b) => key(a.id) < key(b.id) ? -1 : key(a.id) > key(b.id) ? 1 : 0);
    const items = remaining.slice(0, page.limit);
    const hasMore = remaining.length > page.limit;
    const cursor = hasMore ? Buffer.from(key(items[items.length - 1].id)).toString("base64url") : null;
    return Response.json(routes.services.response.parse({
      data: { items, page: { limit: page.limit, cursor, hasMore } }, error: null, meta,
    }), { headers });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }
    return Response.json(errorEnvelope.parse({
      data: null, error: { code: "INTERNAL", message: "Services are temporarily unavailable." }, meta,
    }), { status: 500, headers });
  }
}
