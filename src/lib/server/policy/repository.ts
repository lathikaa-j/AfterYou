import "server-only";
import { z } from "zod";
import { Id } from "@/lib/contracts";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const snapshot = z.object({ id: Id, user_id: Id, service_id: Id, policy_url: z.string().url().nullable(),
  analysed_at: z.string().datetime(), retrieved_at: z.string().datetime().nullable(),
  document_fingerprint: z.string().regex(/^[0-9a-f]{64}$/).nullable(), incomplete_coverage: z.boolean().nullable() });
const citation = z.object({ user_id: Id, analysis_id: Id, finding_id: Id, passage_id: z.string(), exact_quote: z.string() });
const passage = z.object({ user_id: Id, analysis_id: Id, id: z.string(), heading: z.string(), body: z.string(), source_url: z.string().url() });

export async function getLatestPolicySnapshot(client: Client, owner: string, serviceId: string) {
  if (!Id.safeParse(owner).success || !Id.safeParse(serviceId).success) throw new Error("Invalid policy lookup");
  const { data, error } = await client.from("policy_analyses")
    .select("id,user_id,service_id,policy_url,analysed_at,retrieved_at,document_fingerprint,incomplete_coverage")
    .eq("user_id", owner).eq("service_id", serviceId).eq("status", "SUCCEEDED")
    .order("analysed_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const parsed = snapshot.parse(data);
  if (parsed.user_id !== owner || parsed.service_id !== serviceId) throw new Error("Policy owner mismatch");
  return parsed;
}

export async function listPolicyCitations(client: Client, owner: string, analysisId: string) {
  if (!Id.safeParse(owner).success || !Id.safeParse(analysisId).success) throw new Error("Invalid citation lookup");
  const { data: rawCitations, error: citationError } = await client.from("policy_finding_passages")
    .select("user_id,analysis_id,finding_id,passage_id,exact_quote")
    .eq("user_id", owner).eq("analysis_id", analysisId);
  if (citationError) throw citationError;
  const links = z.array(citation).parse(rawCitations);
  const { data: rawPassages, error: passageError } = await client.from("policy_passages")
    .select("user_id,analysis_id,id,heading,body,source_url")
    .eq("user_id", owner).eq("analysis_id", analysisId);
  if (passageError) throw passageError;
  const passages = z.array(passage).parse(rawPassages);
  if (links.some(link => link.user_id !== owner || link.analysis_id !== analysisId) ||
    passages.some(item => item.user_id !== owner || item.analysis_id !== analysisId)) throw new Error("Citation owner mismatch");
  const byId = new Map(passages.map(item => [item.id, item]));
  return links.map(link => {
    const source = byId.get(link.passage_id);
    if (!source || !source.body.includes(link.exact_quote)) throw new Error("Ungrounded persisted citation");
    return { findingId: link.finding_id, passageId: link.passage_id, quote: link.exact_quote,
      heading: source.heading, text: source.body, sourceUrl: source.source_url };
  });
}

export async function listServicesWithPolicySnapshots(client: Client, owner: string) {
  if (!Id.safeParse(owner).success) throw new Error("Invalid owner");
  const { data, error } = await client.from("policy_analyses").select("id,user_id,service_id,policy_url,analysed_at,retrieved_at,document_fingerprint,incomplete_coverage")
    .eq("user_id", owner).eq("status", "SUCCEEDED").order("analysed_at", { ascending: false });
  if (error) throw error;
  const rows = z.array(snapshot).parse(data);
  if (rows.some(row => row.user_id !== owner)) throw new Error("Policy owner mismatch");
  const latest = new Map<string, z.infer<typeof snapshot>>();
  for (const row of rows) if (!latest.has(row.service_id)) latest.set(row.service_id, row);
  return [...latest.values()];
}
