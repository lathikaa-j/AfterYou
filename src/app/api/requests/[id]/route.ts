import { serveRequestHistory } from "@/lib/server/requests/tracker-http";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return serveRequestHistory(request, (await context.params).id);
}
