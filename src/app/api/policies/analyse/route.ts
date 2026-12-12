import { PolicyInput } from "@/lib/contracts";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { listEvidenceForCurrentUser, listServicesForCurrentUser } from "@/lib/server/discovery/persistence";
import { validatePolicyUrl } from "@/lib/server/policy/fetch";
import { isProductionPolicyReady } from "@/lib/server/policy/readiness";
import { associatePolicyUrl, PolicyAssociationError } from "@/lib/server/policy/association";
import { executePolicyJob, PolicyConsentError } from "@/lib/server/policy/execute";
import { PolicyTransactionError } from "@/lib/server/policy/transactions";
import { routes } from "@/lib/contracts";
import { createSupabasePreferencesRepository } from "@/lib/server/preferences/repository";
import { createPreferencesService } from "@/lib/server/preferences/service";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

export const runtime = "nodejs";
const fail = (code: "VALIDATION" | "NOT_FOUND" | "INTERNAL" | "FORBIDDEN" | "CONFLICT", message: string, status: number) => Response.json({ data: null, error: { code, message }, meta: { requestId: crypto.randomUUID(), simulated: false } }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const user = await getVerifiedUser();
  if (!user) return unauthorisedResponse();
  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > 4096) return fail("VALIDATION", "Request is too large", 413);
    input = JSON.parse(text);
  } catch { return fail("VALIDATION", "Invalid JSON", 400); }
  const parsed = PolicyInput.safeParse(input);
  if (!parsed.success || !parsed.data.policyUrl) return fail("VALIDATION", "An explicit policy URL is required", 400);
  try { validatePolicyUrl(parsed.data.policyUrl); }
  catch { return fail("VALIDATION", "Unsupported policy URL", 400); }
  let service;
  let evidence;
  try {
    const services = await listServicesForCurrentUser();
    service = services.find(item => item.id === parsed.data.serviceId);
    if (!service) return fail("NOT_FOUND", "Service was not found", 404);
    evidence = await listEvidenceForCurrentUser();
  } catch { return fail("INTERNAL", "Service could not be loaded", 503); }
  try { associatePolicyUrl(service, evidence, parsed.data.policyUrl); }
  catch (error) {
    if (error instanceof PolicyAssociationError) return fail("VALIDATION", "No unambiguous linked browser observation matches this policy host", 422);
    return fail("VALIDATION", "Unsupported policy URL", 400);
  }
  const client = await createSupabaseServerClient();
  try {
    const preferences = await createPreferencesService(createSupabasePreferencesRepository(client, request.signal), async () => user.id).load();
    if (!preferences.allowExternalAi) return fail("FORBIDDEN", "Enable external AI in privacy preferences before policy analysis", 403);
  } catch { return fail("INTERNAL", "Privacy preferences could not be loaded", 503); }
  if (!isProductionPolicyReady()) return fail("INTERNAL", "Policy analysis is temporarily unavailable", 503);
  try {
    const job = await executePolicyJob(client, user.id, service, evidence, parsed.data.policyUrl, request.signal);
    return Response.json(routes.policy.response.parse({ data: { job }, error: null,
      meta: { requestId: crypto.randomUUID(), simulated: false } }), { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof PolicyConsentError) return fail("FORBIDDEN", error.message, 403);
    if (error instanceof PolicyAssociationError || error instanceof PolicyTransactionError && error.code === "NOT_FOUND") return fail("NOT_FOUND", "Policy association was not found", 404);
    if (error instanceof PolicyTransactionError && error.code === "CONFLICT") return fail("CONFLICT", "Policy job conflict", 409);
    return fail("INTERNAL", "Policy analysis is temporarily unavailable", 503);
  }
}
