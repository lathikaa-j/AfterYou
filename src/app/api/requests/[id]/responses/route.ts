import { serveRequestMonitoring } from "@/lib/server/requests/monitoring";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return serveRequestMonitoring(request, (await context.params).id, "response");
}
