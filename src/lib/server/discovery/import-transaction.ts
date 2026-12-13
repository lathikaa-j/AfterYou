import "server-only";
import { z } from "zod";
import { Evidence, ImportResult, Job } from "@/lib/contracts";
import { mapEvidence, evidenceRow } from "@/lib/server/discovery/persistence";
import { parseOwnedJob } from "@/lib/server/jobs/repository";
import { signJobCommand } from "@/lib/server/jobs/sign-command";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import type { NormalizedImport } from "./import-identity";
import { prepareImport } from "./import-identity";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const resultRow = z.object({ job: z.unknown(), evidence: z.array(evidenceRow).max(100) });
export class ImportTransactionError extends Error {
  constructor(public readonly code: "VALIDATION" | "CONFLICT" | "UNAVAILABLE") {
    super(code === "VALIDATION" ? "Invalid import data." : code === "CONFLICT" ? "The import job cannot be reused." : "Evidence import is temporarily unavailable.");
    this.name = "ImportTransactionError";
  }
}

/** One signed RPC owns import, evidence, and job completion in one database transaction. */
export function prepareSignedImport(owner: string, input: NormalizedImport) {
  const prepared = prepareImport(owner, input);
  const proof = signJobCommand("afteryou.evidence_import.v1", owner, {
    operation: "complete", jobId: prepared.jobId, sourceType: prepared.sourceType, items: prepared.items,
    bindingVersion: "afteryou.import.binding.v1",
  });
  return { prepared, proof };
}

export async function importOwnedEvidence(client: Client, owner: string, input: NormalizedImport, signal?: AbortSignal): Promise<{ result: z.infer<typeof ImportResult>; duplicateCount: number }> {
  const { prepared, proof } = prepareSignedImport(owner, input);
  if (!proof) throw new ImportTransactionError("UNAVAILABLE");
  try {
    const deadline = AbortSignal.timeout(4500);
    const { data, error } = await client.rpc("complete_my_evidence_import", proof)
      .abortSignal(signal ? AbortSignal.any([deadline, signal]) : deadline);
    if (error) throw new ImportTransactionError(error.code === "22023" ? "VALIDATION" : error.code === "23514" ? "CONFLICT" : "UNAVAILABLE");
    const parsed = resultRow.parse(data);
    const job: z.infer<typeof Job> = parseOwnedJob(parsed.job, owner);
    if (job.id !== prepared.jobId || job.type !== "DISCOVERY" || job.status !== "SUCCEEDED") throw new ImportTransactionError("UNAVAILABLE");
    const evidence: z.infer<typeof Evidence>[] = parsed.evidence.map(row => {
      if (row.user_id !== owner || row.synthetic) throw new ImportTransactionError("UNAVAILABLE");
      return mapEvidence(row);
    });
    return { result: ImportResult.parse({ evidence, job }), duplicateCount: prepared.duplicateCount };
  } catch (error) {
    if (error instanceof ImportTransactionError) throw error;
    throw new ImportTransactionError("UNAVAILABLE");
  }
}
