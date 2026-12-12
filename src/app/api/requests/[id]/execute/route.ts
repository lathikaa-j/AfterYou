import { recordRequestHandoff } from "@/lib/server/requests/handoff";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return recordRequestHandoff(request, (await context.params).id);
}
