import { serveRequestDraft } from "@/lib/server/requests/draft";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return serveRequestDraft(request, (await context.params).id);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return serveRequestDraft(request, (await context.params).id, true);
}
