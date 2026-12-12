import "server-only";
import { z } from "zod";
import type { RecommendationDraft } from "@/lib/agents/decision";
import { Id } from "@/lib/contracts";
import { parseOwnedJob, type JobFailureCode } from "@/lib/server/jobs/repository";
import { signJobCommand } from "@/lib/server/jobs/sign-command";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { DecisionInput } from "./input";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Command = { jobId: string; claimId: string } & (
  | { operation: "claim"; serviceIds: string[] }
  | { operation: "check" }
  | { operation: "complete"; drafts: RecommendationDraft[] }
  | { operation: "fail"; errorCode: JobFailureCode }
);

export class RecommendationTransactionError extends Error {
  constructor(public readonly code: "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "UNAVAILABLE") {
    super({
      VALIDATION: "The selection or evidence is no longer valid.",
      NOT_FOUND: "The selected services or job were not found.",
      CONFLICT: "The job is already bound to a different selection or state.",
      UNAVAILABLE: "Recommendation persistence is temporarily unavailable.",
    }[code]);
    this.name = "RecommendationTransactionError";
  }
}

const responseSchema = z.object({ job: z.unknown(), serviceIds: z.array(Id).min(1).max(10), claimed: z.boolean() });

export function createRecommendationTransactions(client: Client, owner: string) {
  return async (command: Command, signal?: AbortSignal) => {
    const proof = signJobCommand("afteryou.recommendation_jobs.v1", owner, command);
    if (!proof) throw new RecommendationTransactionError("UNAVAILABLE");
    try {
      const deadline = AbortSignal.timeout(4500);
      const { data, error } = await client.rpc("mutate_my_recommendation_job", proof)
        .abortSignal(signal ? AbortSignal.any([deadline, signal]) : deadline);
      if (error) {
        throw new RecommendationTransactionError(error.code === "P0002" ? "NOT_FOUND" : error.code === "23514" ? "CONFLICT" :
          error.code === "22023" || error.code === "22P02" || error.code === "23503" ? "VALIDATION" : "UNAVAILABLE");
      }
      const { job: row, serviceIds, claimed } = responseSchema.parse(data);
      const job = parseOwnedJob(row, owner);
      const selection = DecisionInput.parse({ serviceIds }).serviceIds;
      const expected = command.operation === "claim" ? [...command.serviceIds].sort() : undefined;
      if (job.type !== "RECOMMENDATIONS" || job.id !== command.jobId ||
          (claimed && (command.operation !== "claim" || job.status !== "RUNNING")) ||
          (expected && selection.join() !== expected.join()) ||
          (command.operation === "check" && job.status !== "RUNNING") ||
          (command.operation === "fail" && job.status !== "FAILED") ||
          (command.operation === "complete" && (job.status !== "SUCCEEDED" || job.resultRefs.length !== command.drafts.length ||
            job.resultRefs.some(ref => ref.kind !== "recommendation") || new Set(job.resultRefs.map(ref => ref.id)).size !== job.resultRefs.length))) {
        throw new RecommendationTransactionError("UNAVAILABLE");
      }
      return { job, serviceIds: selection, claimed };
    } catch (error) {
      if (error instanceof RecommendationTransactionError) throw error;
      throw new RecommendationTransactionError("UNAVAILABLE");
    }
  };
}
