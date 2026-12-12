import "server-only";
import { z } from "zod";
import { Service as ServiceContract, Evidence as EvidenceContract } from "@/lib/contracts";
import { requireVerifiedUser } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

// Manually maintained row shapes from the reviewed migration; not generated remote types.
const serviceRow = z.object({ id: z.uuid(), user_id: z.uuid(), name: z.string(), relationship: ServiceContract.shape.relationship, last_observed_at: z.string().nullable(), is_essential: z.boolean(), summary: z.string() });
const evidenceRow = z.object({ id: z.uuid(), user_id: z.uuid(), source_type: EvidenceContract.shape.sourceType, source_label: z.string(), observed_at: z.string(), captured_at: z.string(), excerpt: z.string(), synthetic: z.boolean() });
const serviceEvidenceRow = z.object({ user_id: z.uuid(), service_id: z.uuid(), evidence_id: z.uuid() });

export class PersistenceError extends Error {
  constructor() { super("Data could not be loaded"); this.name = "PersistenceError"; }
}

export function mapEvidence(row: z.infer<typeof evidenceRow>) {
  return EvidenceContract.parse({ id: row.id, sourceType: row.source_type, sourceLabel: row.source_label, observedAt: row.observed_at, capturedAt: row.captured_at, excerpt: row.excerpt, synthetic: row.synthetic });
}

export function mapService(row: z.infer<typeof serviceRow>, links: z.infer<typeof serviceEvidenceRow>[]) {
  return ServiceContract.parse({ id: row.id, name: row.name, relationship: row.relationship, lastObservedAt: row.last_observed_at, evidenceIds: links.filter(link => link.user_id === row.user_id && link.service_id === row.id).map(link => link.evidence_id), isEssential: row.is_essential, summary: row.summary });
}

export async function listServicesForCurrentUser() {
  const user = await requireVerifiedUser();
  const client = await createSupabaseServerClient();
  const { data: rows, error } = await client.from("services").select("id,user_id,name,relationship,last_observed_at,is_essential,summary").eq("user_id", user.id).order("name");
  if (error) throw new PersistenceError();
  const parsedServices = z.array(serviceRow).safeParse(rows);
  if (!parsedServices.success) throw new PersistenceError();
  const services = parsedServices.data;
  if (!services.every(row => row.user_id === user.id)) throw new PersistenceError();
  const { data: rawLinks, error: linkError } = await client.from("service_evidence").select("user_id,service_id,evidence_id").eq("user_id", user.id);
  if (linkError) throw new PersistenceError();
  const parsedLinks = z.array(serviceEvidenceRow).safeParse(rawLinks);
  if (!parsedLinks.success) throw new PersistenceError();
  const links = parsedLinks.data;
  if (!links.every(link => link.user_id === user.id)) throw new PersistenceError();
  try { return services.map(row => mapService(row, links)); }
  catch { throw new PersistenceError(); }
}

export async function listEvidenceForCurrentUser() {
  const user = await requireVerifiedUser();
  const client = await createSupabaseServerClient();
  const { data: rows, error } = await client.from("evidence_items").select("id,user_id,source_type,source_label,observed_at,captured_at,excerpt,synthetic").eq("user_id", user.id).order("observed_at", { ascending: false });
  if (error) throw new PersistenceError();
  const parsed = z.array(evidenceRow).safeParse(rows);
  if (!parsed.success || !parsed.data.every(row => row.user_id === user.id)) throw new PersistenceError();
  try { return parsed.data.map(mapEvidence); }
  catch { throw new PersistenceError(); }
}

export { serviceRow, evidenceRow, serviceEvidenceRow };
