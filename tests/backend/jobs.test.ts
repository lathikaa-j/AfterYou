import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { GET } from "@/app/api/jobs/[id]/route";
import { routes } from "@/lib/contracts";
import { createJobRepository } from "@/lib/server/jobs/repository";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const mocks = vi.hoisted(() => ({
  getVerifiedUser: vi.fn(), createClient: vi.fn(), rpc: vi.fn(), from: vi.fn(), select: vi.fn(),
  eq: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.getVerifiedUser,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.createClient }));

const owner = "15f142f1-c845-4c15-980a-10ec8f96406d";
const other = "426c6b8f-e622-40fd-994b-886e951f9b94";
const jobId = "3b446de4-e466-457b-b3e7-b357bd0851e0";
const ref = { kind: "service", id: "c5ff65f2-eb76-42bb-bc32-43d50f9f6e87" } as const;
const writerKey = "a".repeat(64);
const stamp = "2026-12-12T12:15:00+00:00";
const row = {
  user_id: owner, id: jobId, type: "DISCOVERY", status: "QUEUED", progress: 0,
  result_refs: [], error_code: null, created_at: stamp, updated_at: stamp,
};
const chain = { select: mocks.select, eq: mocks.eq, maybeSingle: mocks.maybeSingle };
const makeRepository = async () => createJobRepository(await createSupabaseServerClient(), owner);
const read = (id = jobId) => GET(new Request(`http://localhost/api/jobs/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getVerifiedUser.mockResolvedValue({ id: owner });
  mocks.createClient.mockResolvedValue({ from: mocks.from, rpc: mocks.rpc });
  mocks.from.mockReturnValue(chain);
  mocks.select.mockReturnValue(chain);
  mocks.eq.mockReturnValue(chain);
  mocks.maybeSingle.mockResolvedValue({ data: row, error: null });
  vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", writerKey);
});
afterEach(() => vi.unstubAllEnvs());

describe("agent jobs repository", () => {
  it("creates and transitions via the session RPC without passing an owner or arbitrary error text", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: row })
      .mockResolvedValueOnce({ data: { ...row, status: "RUNNING" } })
      .mockResolvedValueOnce({ data: { ...row, status: "SUCCEEDED", progress: 100, result_refs: [ref] } })
      .mockResolvedValueOnce({ data: { ...row, status: "FAILED", error_code: "AI_UNAVAILABLE" } });
    const repo = await makeRepository();

    await expect(repo.createJob("DISCOVERY", jobId)).resolves.toMatchObject({ status: "QUEUED" });
    await expect(repo.startJob(jobId.toUpperCase())).resolves.toMatchObject({ status: "RUNNING" });
    await expect(repo.completeJob(jobId, [ref])).resolves.toMatchObject({ progress: 100, resultRefs: [ref] });
    await expect(repo.failJob(jobId, "AI_UNAVAILABLE")).resolves.toMatchObject({
      error: { code: "AI_UNAVAILABLE", message: "The AI provider is temporarily unavailable." },
    });
    const commands = [
      { operation: "create", type: "DISCOVERY" }, { operation: "start" },
      { operation: "complete", refs: [ref] }, { operation: "fail", errorCode: "AI_UNAVAILABLE" },
    ];
    expect(mocks.rpc).toHaveBeenCalledTimes(commands.length);
    for (const [index, [name, args]] of mocks.rpc.mock.calls.entries()) {
      expect(name).toBe("mutate_my_agent_job");
      const { p_payload, p_signature } = args;
      expect(Object.keys(args).sort()).toEqual(["p_payload", "p_signature"]);
      expect(p_payload).not.toContain(writerKey);
      expect(p_signature).not.toBe(writerKey);
      const command = JSON.parse(p_payload);
      expect(command).toEqual({ scope: "afteryou.agent_jobs.v1", owner, id: jobId, expires: expect.any(Number), ...commands[index] });
      expect(command.expires).toBeGreaterThan(Math.floor(Date.now() / 1000));
      expect(p_signature).toBe(createHmac("sha256", Buffer.from(writerKey, "hex")).update(p_payload).digest("hex"));
    }
  });

  it("accepts the current state when the caller retries creation using the same owned job ID", async () => {
    mocks.rpc.mockResolvedValue({ data: { ...row, status: "RUNNING" } });
    await expect((await makeRepository()).createJob("DISCOVERY", jobId)).resolves.toMatchObject({ id: jobId, status: "RUNNING" });
  });

  it("fails closed on an unconfigured writer or invalid input", async () => {
    vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "");
    const repo = await makeRepository();
    await expect(repo.createJob("DISCOVERY")).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(repo.startJob("invalid")).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(repo.completeJob(jobId, Array.from({ length: 101 }, () => ref))).rejects.toMatchObject({ code: "VALIDATION" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([["P0002", "NOT_FOUND"], ["23514", "CONFLICT"], ["22023", "VALIDATION"], ["42501", "INTERNAL"]])(
    "sanitizes SQLSTATE %s to %s", async (sqlState, code) => {
      mocks.rpc.mockResolvedValue({ error: { code: sqlState, message: "private provider response" } });
      const promise = (await makeRepository()).startJob(jobId);
      await expect(promise).rejects.toMatchObject({ code });
      await expect(promise).rejects.not.toThrow("private provider response");
    },
  );

  it("rejects a foreign mutation response and a response inconsistent with the requested transition", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ...row, user_id: other, status: "RUNNING" } })
      .mockResolvedValueOnce({ data: row });
    const repo = await makeRepository();
    await expect(repo.startJob(jobId)).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(repo.startJob(jobId)).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("GET /api/jobs/:id", () => {
  it("requires verified auth and validates the path before storage access", async () => {
    mocks.getVerifiedUser.mockResolvedValueOnce(null);
    expect((await read()).status).toBe(401);
    expect((await read("invalid")).status).toBe(400);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("returns the contract envelope for an owner-scoped, uncached read without writer configuration", async () => {
    vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "");
    const response = await read(jobId.toUpperCase());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await response.json();
    expect(routes.job.response.parse(body)).toMatchObject({ data: { id: jobId, status: "QUEUED" }, meta: { simulated: false } });
    expect(body.data).not.toHaveProperty("user_id");
    expect(mocks.from).toHaveBeenCalledWith("agent_jobs");
    expect(mocks.eq.mock.calls).toEqual([["user_id", owner], ["id", jobId]]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns the same 404 for an absent or inaccessible job", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    for (const id of [jobId, other]) {
      const response = await read(id);
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND", message: "Job was not found." } });
    }
  });

  it("hides storage errors, malformed rows, and unexpected foreign rows", async () => {
    mocks.maybeSingle.mockRejectedValueOnce(new Error("private database response"))
      .mockResolvedValueOnce({ data: { ...row, progress: 100 }, error: null })
      .mockResolvedValueOnce({ data: { ...row, user_id: other }, error: null });
    for (let i = 0; i < 3; i++) {
      const response = await read();
      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({
        error: { code: "INTERNAL", message: "Job storage is temporarily unavailable." },
      });
    }
  });
});
