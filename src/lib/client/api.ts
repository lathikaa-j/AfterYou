import { isMockApiEnabled } from "./config";
import { routes } from "@/lib/contracts";
import { z } from "zod";
export async function contractRequest<K extends keyof typeof routes>(key: K, options: { path?: string; body?: unknown } = {}): Promise<z.infer<(typeof routes)[K]["response"]>["data"]> {
  if (isMockApiEnabled() && typeof window === "undefined") throw new Error("Browser mock API is required");
  const route = routes[key];
  const body = "request" in route ? route.request.parse(options.body) : undefined;
  const response = await fetch(options.path || route.path, { method: route.method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw: unknown = await response.json();
  if (!response.ok) { const error = z.object({ error: z.object({ message: z.string() }) }).safeParse(raw); throw new Error(error.success ? error.data.error.message : "API request failed"); }
  return route.response.parse(raw).data as z.infer<(typeof routes)[K]["response"]>["data"];
}
