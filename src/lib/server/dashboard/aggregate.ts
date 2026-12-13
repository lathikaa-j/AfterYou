import "server-only";
import { z } from "zod";
import { Dashboard, Relationship } from "@/lib/contracts";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const policyRow = z.object({ service_id: z.string().uuid() });
const relationshipRow = z.object({ id: z.string().uuid(), relationship: Relationship });

export async function aggregateDashboard(client: Client, owner: string) {
  const [services, evidence, recommendations, requests, confirmed, policies] = await Promise.all([
    client.from("services").select("id,relationship", { count: "exact" }).eq("user_id", owner),
    client.from("evidence_items").select("id", { count: "exact", head: true }).eq("user_id", owner),
    client.from("recommendations").select("id", { count: "exact", head: true }).eq("user_id", owner).eq("status", "PROPOSED"),
    client.from("privacy_requests").select("id", { count: "exact", head: true }).eq("user_id", owner).neq("status", "COMPANY_CONFIRMED"),
    client.from("privacy_requests").select("id", { count: "exact", head: true }).eq("user_id", owner).eq("status", "COMPANY_CONFIRMED"),
    client.from("policy_analyses").select("service_id", { count: "exact" }).eq("user_id", owner).eq("status", "SUCCEEDED"),
  ]);
  if (services.error || evidence.error || recommendations.error || requests.error || confirmed.error || policies.error ||
      evidence.count === null || recommendations.count === null || requests.count === null || confirmed.count === null) {
    throw new Error("Dashboard retrieval unavailable");
  }
  const serviceRows = z.array(relationshipRow).parse(services.data);
  const policyRows = z.array(policyRow).parse(policies.data);
  const ids = new Set(serviceRows.map(row => row.id));
  if (ids.size !== serviceRows.length || services.count !== serviceRows.length || policies.count !== policyRows.length || policyRows.some(row => !ids.has(row.service_id))) throw new Error("Dashboard data inconsistent");
  const data = Dashboard.parse({ services: ids.size, recommendationsPending: recommendations.count,
    requestsOpen: requests.count, requestsCompanyConfirmed: confirmed.count });
  const relationships = Object.fromEntries(Relationship.options.map(value => [value, serviceRows.filter(row => row.relationship === value).length])) as Record<z.infer<typeof Relationship>, number>;
  return { data, evidenceCount: evidence.count, analysedServices: new Set(policyRows.map(row => row.service_id)).size, relationships };
}

export async function aggregateAvailableDashboard(client: Client, owner: string) {
  const [services, evidence, policies, recommendations] = await Promise.all([
    client.from("services").select("id,relationship", { count: "exact" }).eq("user_id", owner),
    client.from("evidence_items").select("id", { count: "exact", head: true }).eq("user_id", owner),
    client.from("policy_analyses").select("service_id", { count: "exact" }).eq("user_id", owner).eq("status", "SUCCEEDED"),
    client.from("recommendations").select("id", { count: "exact", head: true }).eq("user_id", owner).eq("status", "PROPOSED"),
  ]);
  if (services.error || evidence.error || policies.error || recommendations.error || evidence.count === null || recommendations.count === null)
    throw new Error("Dashboard retrieval unavailable");
  const serviceRows = z.array(relationshipRow).parse(services.data);
  const policyRows = z.array(policyRow).parse(policies.data);
  const ids = new Set(serviceRows.map(row => row.id));
  if (ids.size !== serviceRows.length || services.count !== serviceRows.length || policies.count !== policyRows.length || policyRows.some(row => !ids.has(row.service_id))) throw new Error("Dashboard data inconsistent");
  return { services: ids.size, evidence: evidence.count, analysed: new Set(policyRows.map(row => row.service_id)).size,
    recommendationsPending: recommendations.count,
    relationships: Relationship.options.map(value => ({ label: value, count: serviceRows.filter(row => row.relationship === value).length })) };
}
