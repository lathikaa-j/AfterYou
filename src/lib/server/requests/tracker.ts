import "server-only";
import { z } from "zod";
import { Dashboard, Id, PrivacyRequest } from "@/lib/contracts";
import { toRequestPage, type RequestPage } from "@/lib/requests/tracker";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const CountFields = Dashboard.pick({ requestsOpen: true, requestsCompanyConfirmed: true });
const Counts = CountFields.extend({ owner: Id });
const Rows = z.object({ owner: Id, items: z.array(PrivacyRequest).max(101) });
const Detail = z.object({ owner: Id, request: PrivacyRequest });

export async function readOwnedRequestCounts(client: Client, owner: string): Promise<z.infer<typeof CountFields>> {
  const { data, error } = await client.rpc("read_my_request_counts");
  const counts = Counts.safeParse(data);
  if (error || !counts.success || counts.data.owner !== owner) throw new Error("Request counts unavailable");
  return CountFields.parse(counts.data);
}

export async function listOwnedRequests(client: Client, owner: string, page: RequestPage) {
  const { data, error } = await client.rpc("read_my_requests", {
    p_limit: page.limit, p_after_prepared_at: page.after?.preparedAt ?? null, p_after_id: page.after?.id ?? null, p_status: page.status,
  });
  const result = Rows.safeParse(data);
  if (error || !result.success || result.data.owner !== owner || result.data.items.length > page.limit + 1 ||
      new Set(result.data.items.map(item => item.id)).size !== result.data.items.length ||
      result.data.items.some(item => item.id === page.after?.id || (page.status && item.status !== page.status) ||
        item.timeline.some(event => event.simulated))) throw new Error("Request list unavailable");
  return toRequestPage(result.data.items, page);
}

export async function readOwnedRequest(client: Client, owner: string, id: string) {
  const { data, error } = await client.rpc("read_my_request_monitoring", { p_id: id });
  if (error) throw new Error("Request detail unavailable");
  if (data === null) return null;
  const result = Detail.safeParse(data);
  if (!result.success || result.data.owner !== owner || result.data.request.id !== id ||
      result.data.request.timeline.some(event => event.simulated)) throw new Error("Request detail unavailable");
  return result.data.request;
}
