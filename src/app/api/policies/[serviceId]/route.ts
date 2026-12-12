import { z } from "zod";
import { Id, Finding, routes } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { listServicesForCurrentUser } from "@/lib/server/discovery/persistence";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const analysisRow = z.object({ id: Id, user_id: Id, service_id: Id, policy_url: z.string().url().nullable(), analysed_at: z.string().datetime(), status: z.enum(["SUCCEEDED", "FAILED"]) });
const findingRow = z.object({ id: Id, user_id: Id, service_id: Id, claim: z.string(), classification: Finding.shape.classification, source: z.string(), explanation: z.string(), limitations: z.string(), observed_at: z.string().datetime().nullable(), analysed_at: z.string().datetime() });
const evidenceRow = z.object({ user_id: Id, finding_id: Id, evidence_id: Id });
const fail = (code: "VALIDATION" | "NOT_FOUND" | "INTERNAL", message: string, status: number) => Response.json({ data: null, error: { code, message }, meta: { requestId: crypto.randomUUID(), simulated: false } }, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(_request: Request, context: { params: Promise<{ serviceId: string }> }) {
  const user = await getVerifiedUser();
  if (!user) return unauthorisedResponse();
  const { serviceId } = await context.params;
  if (!Id.safeParse(serviceId).success) return fail("VALIDATION", "Invalid service ID", 400);
  try {
    const owned = await listServicesForCurrentUser();
    if (!owned.some(item => item.id === serviceId)) return fail("NOT_FOUND", "Policy analysis was not found", 404);
    const client = await createSupabaseServerClient();
    const { data: rawAnalysis, error: analysisError } = await client.from("policy_analyses").select("id,user_id,service_id,policy_url,analysed_at,status").eq("user_id", user.id).eq("service_id", serviceId).eq("status", "SUCCEEDED").order("analysed_at", { ascending: false }).limit(1).maybeSingle();
    if (analysisError) throw analysisError;
    if (!rawAnalysis) return fail("NOT_FOUND", "Policy analysis was not found", 404);
    const analysis = analysisRow.parse(rawAnalysis);
    if (analysis.user_id !== user.id || analysis.service_id !== serviceId) throw new Error("Owner mismatch");
    const { data: rawFindings, error: findingsError } = await client.from("privacy_findings").select("id,user_id,service_id,claim,classification,source,explanation,limitations,observed_at,analysed_at").eq("user_id", user.id).eq("service_id", serviceId).eq("policy_analysis_id", analysis.id);
    if (findingsError) throw findingsError;
    const findings = z.array(findingRow).parse(rawFindings);
    if (findings.some(item => item.user_id !== user.id || item.service_id !== serviceId)) throw new Error("Owner mismatch");
    const ids = findings.map(item => item.id);
    const { data: rawLinks, error: linksError } = ids.length ? await client.from("finding_evidence").select("user_id,finding_id,evidence_id").eq("user_id", user.id).in("finding_id", ids) : { data: [], error: null };
    if (linksError) throw linksError;
    const links = z.array(evidenceRow).parse(rawLinks);
    if (links.some(item => item.user_id !== user.id || !ids.includes(item.finding_id))) throw new Error("Owner mismatch");
    const result = { serviceId, policyUrl: analysis.policy_url, analysedAt: analysis.analysed_at, findings: findings.map(item => ({ id: item.id, serviceId, claim: item.claim, classification: item.classification, evidenceIds: links.filter(link => link.finding_id === item.id).map(link => link.evidence_id), source: item.source, explanation: item.explanation, limitations: item.limitations, observedAt: item.observed_at, analysedAt: item.analysed_at })) };
    return Response.json(routes.policyResult.response.parse({ data: result, error: null, meta: { requestId: crypto.randomUUID(), simulated: false } }), { headers: { "Cache-Control": "private, no-store" } });
  } catch { return fail("INTERNAL", "Policy analysis is temporarily unavailable", 503); }
}
