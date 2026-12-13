import { serveRequestHistory } from "@/lib/server/requests/tracker-http";

export async function GET(request: Request) {
  return serveRequestHistory(request);
}
