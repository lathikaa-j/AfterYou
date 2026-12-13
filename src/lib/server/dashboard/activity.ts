import "server-only";
import { z } from "zod";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const event = z.object({ id: z.string().uuid(), at: z.string().datetime({ offset: true }), label: z.string() });
const evidenceRow = z.object({ id: z.string().uuid(), captured_at: z.string().datetime({ offset: true }) });
const policyRow = z.object({ id: z.string().uuid(), analysed_at: z.string().datetime({ offset: true }) });
const jobRow = z.object({ id: z.string().uuid(), type: z.enum(["DISCOVERY", "POLICY", "RECOMMENDATIONS", "RESPONSE"]), status: z.enum(["QUEUED", "RUNNING", "SUCCEEDED", "FAILED"]), updated_at: z.string().datetime({ offset: true }) });

export async function listRecentDashboardActivity(client: Client, owner: string) {
  const [evidence, policies, jobs] = await Promise.all([
    client.from("evidence_items").select("id,captured_at").eq("user_id", owner).order("captured_at", { ascending: false }).limit(5),
    client.from("policy_analyses").select("id,analysed_at").eq("user_id", owner).eq("status", "SUCCEEDED").order("analysed_at", { ascending: false }).limit(5),
    client.from("agent_jobs").select("id,type,status,updated_at").eq("user_id", owner).order("updated_at", { ascending: false }).limit(5),
  ]);
  if (evidence.error || policies.error || jobs.error) throw new Error("Activity unavailable");
  const entries = [
    ...z.array(evidenceRow).parse(evidence.data).map(row => ({ id: row.id, at: row.captured_at, label: "Evidence captured" })),
    ...z.array(policyRow).parse(policies.data).map(row => ({ id: row.id, at: row.analysed_at, label: "Policy analysis available" })),
    ...z.array(jobRow).parse(jobs.data).map(row => ({ id: row.id, at: row.updated_at, label: `${row.type.toLowerCase()} job ${row.status.toLowerCase()}` })),
  ];
  return z.array(event).parse(entries).sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, 8);
}
