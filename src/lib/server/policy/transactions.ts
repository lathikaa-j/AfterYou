import "server-only";
import { z } from "zod";
import { Id, Job } from "@/lib/contracts";
import { parseOwnedJob, type JobFailureCode } from "@/lib/server/jobs/repository";
import { signJobCommand } from "@/lib/server/jobs/sign-command";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import type { ExtractedPolicy } from "./extract";
import type { PolicyFindingDraft } from "@/lib/agents/policy";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const response = z.object({ job: z.unknown(), claimed: z.boolean() });
type Command = { jobId: string; claimId: string } & (
  | { operation: "claim"; serviceId: string; policyUrl: string; host: string; evidenceId: string; bucket: number }
  | { operation: "complete"; document: ExtractedPolicy; findings: PolicyFindingDraft[] }
  | { operation: "fail"; errorCode: JobFailureCode }
);

export class PolicyTransactionError extends Error {
  constructor(public readonly code: "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "UNAVAILABLE") {
    super("Policy job persistence is unavailable.");
  }
}

export function createPolicyTransactions(client: Client, owner: string) {
  return async (command: Command, signal?: AbortSignal): Promise<{ job: Job; claimed: boolean }> => {
    if (!Id.safeParse(command.jobId).success || !Id.safeParse(command.claimId).success) throw new PolicyTransactionError("VALIDATION");
    const proof = signJobCommand("afteryou.policy_jobs.v1", owner, command);
    if (!proof) throw new PolicyTransactionError("UNAVAILABLE");
    try {
      const timeout = AbortSignal.timeout(4500);
      const { data, error } = await client.rpc("mutate_my_policy_job", proof)
        .abortSignal(signal ? AbortSignal.any([timeout, signal]) : timeout);
      if (error) throw new PolicyTransactionError(error.code === "P0002" ? "NOT_FOUND" : error.code === "23514" ? "CONFLICT" :
        error.code === "22023" || error.code === "22P02" ? "VALIDATION" : "UNAVAILABLE");
      const parsed = response.parse(data);
      const job = parseOwnedJob(parsed.job, owner);
      if (job.id !== command.jobId || job.type !== "POLICY" ||
        parsed.claimed && (command.operation !== "claim" || job.status !== "RUNNING") ||
        command.operation === "complete" && job.status !== "SUCCEEDED" ||
        command.operation === "fail" && job.status !== "FAILED") throw new PolicyTransactionError("UNAVAILABLE");
      return { job, claimed: parsed.claimed };
    } catch (error) {
      if (error instanceof PolicyTransactionError) throw error;
      throw new PolicyTransactionError("UNAVAILABLE");
    }
  };
}
