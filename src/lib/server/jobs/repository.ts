import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import { Id, Job } from "@/lib/contracts";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
export type JobType = Job["type"];
export type JobResultRef = Job["resultRefs"][number];
const failureMessages = {
  AI_UNAVAILABLE: "The AI provider is temporarily unavailable.",
  RATE_LIMITED: "The job was rate limited.",
  INTERNAL: "The job could not be completed.",
} as const;
const failureCode = z.enum(["AI_UNAVAILABLE", "RATE_LIMITED", "INTERNAL"]);
export type JobFailureCode = z.infer<typeof failureCode>;

type JobErrorCode = "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "INTERNAL";
export class JobRepositoryError extends Error {
  constructor(public readonly code: JobErrorCode) {
    super({
      VALIDATION: "Invalid job parameters.",
      NOT_FOUND: "Job was not found.",
      CONFLICT: "The job cannot make that state transition.",
      INTERNAL: "Job storage is temporarily unavailable.",
    }[code]);
    this.name = "JobRepositoryError";
  }
}

const rowSchema = z.object({
  user_id: Id,
  id: Id,
  type: Job.shape.type,
  status: Job.shape.status,
  progress: Job.shape.progress,
  result_refs: Job.shape.resultRefs.max(100),
  error_code: failureCode.nullable(),
  created_at: Job.shape.createdAt,
  updated_at: Job.shape.updatedAt,
});

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new JobRepositoryError("VALIDATION");
  return parsed.data;
}

function mapJob(input: unknown, owner: string): Job {
  const parsed = rowSchema.safeParse(input);
  if (!parsed.success || parsed.data.user_id !== owner) throw new JobRepositoryError("INTERNAL");
  const row = parsed.data;
  if (row.progress !== (row.status === "SUCCEEDED" ? 100 : 0) ||
      (row.status === "FAILED") !== (row.error_code !== null) ||
      (row.status !== "SUCCEEDED" && row.result_refs.length !== 0)) {
    throw new JobRepositoryError("INTERNAL");
  }
  return {
    id: row.id, type: row.type, status: row.status, progress: row.progress,
    resultRefs: row.result_refs,
    error: row.error_code ? { code: row.error_code, message: failureMessages[row.error_code] } : null,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

type Mutation =
  | { operation: "create"; id: string; type: JobType }
  | { operation: "start"; id: string }
  | { operation: "complete"; id: string; refs: JobResultRef[] }
  | { operation: "fail"; id: string; errorCode: JobFailureCode };

const resultingStatus = { start: "RUNNING", complete: "SUCCEEDED", fail: "FAILED" } as const;

/** Pass the session client and the ID from the shared verified-user helper. */
export function createJobRepository(client: Client, verifiedUserId: string) {
  const owner = parseInput(Id, verifiedUserId).toLowerCase();

  async function mutate(operation: Mutation): Promise<Job> {
    const writerKey = process.env.AFTERYOU_JOB_WRITER_KEY;
    if (!writerKey || !/^[a-f0-9]{64}$/.test(writerKey)) throw new JobRepositoryError("INTERNAL");
    try {
      const payload = JSON.stringify({ scope: "afteryou.agent_jobs.v1", owner, expires: Math.floor(Date.now() / 1000) + 30, ...operation });
      const signature = createHmac("sha256", Buffer.from(writerKey, "hex")).update(payload).digest("hex");
      const { data, error } = await client.rpc("mutate_my_agent_job", { p_payload: payload, p_signature: signature });
      if (error) {
        const code = error.code === "P0002" ? "NOT_FOUND" : error.code === "23514" ? "CONFLICT" :
          error.code === "22023" ? "VALIDATION" : "INTERNAL";
        throw new JobRepositoryError(code);
      }
      const job = mapJob(data, owner);
      if (job.id !== operation.id || (operation.operation === "create"
        ? job.type !== operation.type : job.status !== resultingStatus[operation.operation])) {
        throw new JobRepositoryError("INTERNAL");
      }
      return job;
    } catch (error) {
      if (error instanceof JobRepositoryError) throw error;
      throw new JobRepositoryError("INTERNAL");
    }
  }

  return {
    createJob: async (type: JobType, id: string = randomUUID()) => mutate({
      operation: "create", id: parseInput(Id, id).toLowerCase(), type: parseInput(Job.shape.type, type),
    }),
    startJob: async (id: string) => mutate({ operation: "start", id: parseInput(Id, id).toLowerCase() }),
    completeJob: async (id: string, refs: JobResultRef[]) => mutate({
      operation: "complete", id: parseInput(Id, id).toLowerCase(),
      refs: parseInput(Job.shape.resultRefs.max(100), refs),
    }),
    failJob: async (id: string, code: JobFailureCode) => mutate({
      operation: "fail", id: parseInput(Id, id).toLowerCase(), errorCode: parseInput(failureCode, code),
    }),
    async getJob(id: string): Promise<Job | null> {
      const jobId = parseInput(Id, id).toLowerCase();
      try {
        const { data, error } = await client.from("agent_jobs")
          .select("id,user_id,type,status,progress,result_refs,error_code,created_at,updated_at")
          .eq("user_id", owner).eq("id", jobId).maybeSingle();
        if (error) throw new JobRepositoryError("INTERNAL");
        if (data === null) return null;
        const job = mapJob(data, owner);
        if (job.id !== jobId) throw new JobRepositoryError("INTERNAL");
        return job;
      } catch {
        throw new JobRepositoryError("INTERNAL");
      }
    },
  };
}
