import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/recommendations/route";
import { POST } from "@/app/api/recommendations/generate/route";
import { AiProviderError } from "@/lib/ai/provider";
import { routes } from "@/lib/contracts";
import { generateOwnedRecommendationDrafts } from "@/lib/server/recommendations/generate";
import { requireRecommendationsPageAccess } from "@/lib/server/recommendations/page-access";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), redirect: vi.fn(), createClient: vi.fn(), rpc: vi.fn(), getProvider: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.createClient }));
vi.mock("@/lib/server/ai/groq", () => ({ getGroqAiProvider: mocks.getProvider }));

const [owner, other, serviceId, jobId, evidenceId, claimId] = Array.from({ length: 6 }, () => crypto.randomUUID());
const row = { owner, serviceId, action: "ACCESS", rationale: "Owner-scoped rationale.", evidenceIds: [evidenceId],
  status: "PROPOSED", createdAt: "2026-12-12T00:00:00Z", decidedAt: null };
const get = (query = "") => GET(new Request(`http://localhost/api/recommendations${query}`));
const post = (body: unknown, key?: string, headers: Record<string, string> = {}) => POST(new Request("http://localhost/api/recommendations/generate", {
  method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}), ...headers },
}));
const context = [{ owner, id: serviceId, relationship: "ACCOUNT", essential: false,
  evidence: [{ id: evidenceId, source: "EMAIL", synthetic: false }], findings: [] }];
const job = { id: jobId, user_id: owner, type: "RECOMMENDATIONS", status: "RUNNING", progress: 0, result_refs: [],
  error_code: null, created_at: row.createdAt, updated_at: row.createdAt };
const success = { ...job, status: "SUCCEEDED", progress: 100, result_refs: [{ kind: "recommendation", id: crypto.randomUUID() }] };
const result = (currentJob: unknown = job, claimed = false) => ({ job: currentJob, claimed, serviceIds: [serviceId] });
const rpc = (data: unknown, error?: { code: string }) => mocks.rpc.mockReturnValueOnce({ abortSignal: vi.fn().mockResolvedValue({ data, error }) });
const commands = () => mocks.rpc.mock.calls.filter(([name]) => name === "mutate_my_recommendation_job")
  .map(([, proof]) => JSON.parse(proof.p_payload));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.redirect.mockImplementation(() => { throw new Error("Redirected"); });
  mocks.auth.mockResolvedValue({ id: owner });
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
  vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_GENERATION", "");
  vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "a".repeat(64));
});
afterEach(() => vi.unstubAllEnvs());

describe("recommendation HTTP and owner boundaries", () => {
  it("checks the session on the production page itself even when the mock flag is set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
    mocks.auth.mockResolvedValueOnce(null);
    await expect(requireRecommendationsPageAccess()).rejects.toThrow("Redirected");
    expect(mocks.auth).toHaveBeenCalledOnce();
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/login?next=%2Frecommendations");
    await expect(requireRecommendationsPageAccess()).resolves.toBeUndefined();
  });

  it("requires Auth, validates input and keeps live generation closed without calling persistence or Groq", async () => {
    mocks.auth.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    expect((await get()).status).toBe(401);
    expect((await post({ serviceIds: [serviceId] })).status).toBe(401);
    expect((await get("?cursor=invalid")).status).toBe(400);
    expect((await post({ serviceIds: [serviceId, serviceId.toUpperCase()] })).status).toBe(400);
    expect((await post({ serviceIds: [serviceId], owner: other })).status).toBe(400);
    expect((await post({ serviceIds: [serviceId], padding: "x".repeat(4200) })).status).toBe(400);
    const unavailable = await post({ serviceIds: [serviceId] });
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({ data: null, meta: { simulated: false } });
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.getProvider).not.toHaveBeenCalled();
  });

  it("rejects cross-site or non-JSON generation before creating a job", async () => {
    vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_GENERATION", "true");
    const body = { serviceIds: [serviceId] };
    expect((await post(body, jobId, { "Content-Type": "text/plain" })).status).toBe(400);
    expect((await post(body, jobId, { "Sec-Fetch-Site": "cross-site" })).status).toBe(400);
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.getProvider).not.toHaveBeenCalled();
  });

  it("returns validated cursor pages without leaking the owner field", async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()].sort();
    mocks.rpc.mockResolvedValueOnce({ data: ids.map(id => ({ ...row, id })) }).mockResolvedValueOnce({ data: [{ ...row, id: ids[1] }] });
    const result = await get("?limit=1");
    expect(result.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await result.json();
    const first = routes.recommendations.response.parse(body).data;
    expect(body.data.items[0]).not.toHaveProperty("owner");
    expect(first.items[0].id).toBe(ids[0]);
    expect(first.page.hasMore).toBe(true);
    expect((await get(`?limit=1&cursor=${first.page.cursor}`)).status).toBe(200);
    expect(mocks.rpc).toHaveBeenLastCalledWith("read_my_recommendations", { p_limit: 1, p_after: ids[0] });
  });

  it("fails closed on foreign rows and does not expose raw database errors", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ ...row, owner: other, id: jobId }] })
      .mockRejectedValueOnce(new Error("sensitive database response"));
    for (let i = 0; i < 2; i++) {
      const response = await get();
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ data: null, error: { message: "Recommendations are temporarily unavailable." } });
    }
  });

  it("uses the claimed job's stored selection and requires complete owned context before any AI call", async () => {
    const client = await createSupabaseServerClient();
    const signal = new AbortController().signal;
    const call = () => generateOwnedRecommendationDrafts(client, owner, jobId, claimId, signal);
    rpc(null, { code: "23514" });
    await expect(call()).rejects.toMatchObject({ code: "CONFLICT" });
    rpc(result()); rpc([]);
    await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });
    rpc(result()); rpc([{ ...context[0], owner: other }]);
    await expect(call()).rejects.toMatchObject({ code: "UNAVAILABLE" });
    rpc(result()); rpc(context); rpc(null);
    await expect(call()).resolves.toMatchObject([{ action: "ACCESS", evidenceIds: [evidenceId] }]);
    expect(mocks.getProvider).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenLastCalledWith("read_my_privacy_preferences");
  });

  it("uses a single completion RPC for proposals and job success, then reuses the committed job on retry", async () => {
    vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_GENERATION", "true");
    const body = { serviceIds: [serviceId] };
    expect((await post(body)).status).toBe(400);
    rpc(result(job, true)); rpc(result()); rpc(context); rpc(null); rpc(result(success));
    const generated = await post(body, jobId);
    expect(generated.status).toBe(202);
    const response = routes.generate.response.parse(await generated.json());
    expect(response.data.job).toMatchObject({ status: "SUCCEEDED", id: jobId });
    expect(response.meta.simulated).toBe(false);
    expect(commands().map(command => command.operation)).toEqual(["claim", "check", "complete"]);
    expect(commands()[2]).toMatchObject({ owner, jobId, claimId: commands()[0].claimId,
      drafts: [{ serviceId, action: "ACCESS", evidenceIds: [evidenceId] }] });
    expect(mocks.getProvider).not.toHaveBeenCalled();
    rpc(result(success));
    expect((await post(body, jobId)).status).toBe(202);
    expect(commands().map(command => command.operation)).toEqual(["claim", "check", "complete", "claim"]);
  });

  it("does not regenerate on a running retry, missing writer, or a conflicting selection", async () => {
    vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_GENERATION", "true");
    vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "");
    expect((await post({ serviceIds: [serviceId] }, jobId)).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
    vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "a".repeat(64));
    rpc(result());
    expect((await post({ serviceIds: [serviceId] }, jobId)).status).toBe(202);
    rpc(null, { code: "23514" });
    expect((await post({ serviceIds: [other] }, jobId)).status).toBe(409);
    expect(commands().map(command => command.operation)).toEqual(["claim", "claim"]);
    expect(mocks.getProvider).not.toHaveBeenCalled();
  });

  it("records an allowlisted failure for the owned claim when consented provider work fails", async () => {
    vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_GENERATION", "true");
    mocks.getProvider.mockReturnValue({ generate: vi.fn().mockRejectedValue(new AiProviderError("RATE_LIMIT", "private message")) });
    rpc(result(job, true)); rpc(result()); rpc(context);
    rpc({ userId: owner, allowExternalAi: true, redactBeforeAi: true, notifyOnResponse: true, protectedServiceIds: [], updatedAt: row.createdAt });
    rpc(result({ ...job, status: "FAILED", error_code: "RATE_LIMITED" }));
    const response = await post({ serviceIds: [serviceId] }, jobId);
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ data: { job: { status: "FAILED", error: { code: "RATE_LIMITED" } } } });
    expect(commands().at(-1)).toMatchObject({ operation: "fail", errorCode: "RATE_LIMITED" });
    expect(JSON.stringify(commands())).not.toContain("private message");
  });

  it("preserves an uncertain completion for reconciliation by the same stable ID", async () => {
    vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_GENERATION", "true");
    rpc(result(job, true)); rpc(result()); rpc(context); rpc(null); rpc(null, { code: "FETCH_ERROR" });
    expect((await post({ serviceIds: [serviceId] }, jobId)).status).toBe(503);
    expect(commands().map(command => command.operation)).toEqual(["claim", "check", "complete"]);
    rpc(result(success));
    expect((await post({ serviceIds: [serviceId] }, jobId)).status).toBe(202);
    expect(commands().map(command => command.operation)).toEqual(["claim", "check", "complete", "claim"]);
  });
});
