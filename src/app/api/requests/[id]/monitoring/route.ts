import { serveRequestMonitoring } from "@/lib/server/requests/monitoring";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return serveRequestMonitoring(request, (await context.params).id, "read");
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return serveRequestMonitoring(request, (await context.params).id, "submit");
}
