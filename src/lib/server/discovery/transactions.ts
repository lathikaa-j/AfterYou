import "server-only";
import { z } from "zod";
import { Job, Relationship } from "@/lib/contracts";
import { parseOwnedJob, type JobFailureCode } from "@/lib/server/jobs/repository";
import { signJobCommand } from "@/lib/server/jobs/sign-command";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import type { ServicePlan } from "./service-plan";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const response = z.object({ job: z.unknown(), claimed: z.boolean() });
const snapshotSchema = z.object({ id: z.uuid(), fingerprint: z.string().regex(/^[0-9a-f]{64}$/) });
const findingSchema = z.object({ name: z.string().min(1).max(253), relationship: Relationship,
  evidenceIds: z.array(z.uuid()).min(1).max(100), summary: z.string().max(500),
  confidence: z.enum(["LOW", "MEDIUM", "HIGH"]) });
type Command = { jobId: string; claimId: string } & (
  | { operation: "claim"; evidence: z.infer<typeof snapshotSchema>[] }
  | { operation: "complete"; findings: (Pick<ServicePlan, "name" | "relationship" | "evidenceIds" | "summary"> & { confidence: "LOW" | "MEDIUM" | "HIGH" })[] }
  | { operation: "fail"; errorCode: JobFailureCode }
);

export class DiscoveryTransactionError extends Error {
  constructor(public readonly code: "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "UNAVAILABLE") {
    super({ VALIDATION: "Discovery selection or result is invalid.", NOT_FOUND: "Selected evidence was not found.",
      CONFLICT: "The Discovery job cannot make that transition.", UNAVAILABLE: "Discovery persistence is unavailable." }[code]);
    this.name = "DiscoveryTransactionError";
  }
}

export function createDiscoveryTransactions(client: Client, owner: string) {
  return async (command: Command, signal?: AbortSignal): Promise<{ job: z.infer<typeof Job>; claimed: boolean }> => {
    const payload = command.operation === "claim" ? { ...command, evidence: z.array(snapshotSchema).min(1).max(100).parse(command.evidence) }
      : command.operation === "complete" ? { ...command, findings: z.array(findingSchema).max(100).parse(command.findings) }
      : command;
    const proof = signJobCommand("afteryou.discovery_jobs.v1", owner, payload);
    if (!proof) throw new DiscoveryTransactionError("UNAVAILABLE");
    try {
      const deadline = AbortSignal.timeout(4500);
      const { data, error } = await client.rpc("mutate_my_discovery_job", proof)
        .abortSignal(signal ? AbortSignal.any([deadline, signal]) : deadline);
      if (error) throw new DiscoveryTransactionError(error.code === "P0002" ? "NOT_FOUND" : error.code === "23514" ? "CONFLICT" :
        error.code === "22023" || error.code === "22P02" ? "VALIDATION" : "UNAVAILABLE");
      const parsed = response.parse(data);
      const job = parseOwnedJob(parsed.job, owner);
      if (job.id !== command.jobId || job.type !== "DISCOVERY" ||
          (parsed.claimed && (command.operation !== "claim" || job.status !== "RUNNING")) ||
          (command.operation === "complete" && job.status !== "SUCCEEDED") ||
          (command.operation === "fail" && job.status !== "FAILED")) throw new DiscoveryTransactionError("UNAVAILABLE");
      return { job, claimed: parsed.claimed };
    } catch (error) {
      if (error instanceof DiscoveryTransactionError) throw error;
      throw new DiscoveryTransactionError("UNAVAILABLE");
    }
  };
}
