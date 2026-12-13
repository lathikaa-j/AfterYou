import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as approve } from "@/app/api/recommendations/[id]/approve/route";
import { POST as reject } from "@/app/api/recommendations/[id]/reject/route";
import { routes } from "@/lib/contracts";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), client: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));

const [owner, other, id, serviceId, evidenceId, requestId] = Array.from({ length: 6 }, () => crypto.randomUUID());
const approved = {
  owner, requestId, recommendation: {
    id, serviceId, action: "ACCESS", rationale: "Historical evidence supports reviewing an access request.",
    evidenceIds: [evidenceId], status: "APPROVED", createdAt: "2026-12-12T00:00:00Z", decidedAt: "2026-12-13T00:00:00Z",
  },
};
const rejected = { owner, requestId: null, recommendation: { ...approved.recommendation, status: "REJECTED" } };

function post(handler: typeof approve, body: unknown = {}, recId = id, headers: Record<string, string> = {}) {
  return handler(new Request(`http://localhost/api/recommendations/${recId}`, {
    method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers },
  }), { params: Promise.resolve({ id: recId }) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ id: owner });
  mocks.client.mockResolvedValue({ rpc: mocks.rpc });
  vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "a".repeat(64));
  vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_DECISIONS", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("production recommendation decisions", () => {
  it("requires verified Auth and defaults to unavailable without calling the RPC", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await post(approve)).status).toBe(401);
    vi.stubEnv("AFTERYOU_ENABLE_RECOMMENDATION_DECISIONS", "");
    expect((await post(reject)).status).toBe(503);
    expect(mocks.client).not.toHaveBeenCalled();
  });

  it("rejects identity and material tampering, oversized input, invalid IDs and cross-site posts", async () => {
    for (const body of [{ owner: other }, { action: "ERASURE" }, { reason: "x".repeat(2001) },
      { reason: "\0" }, { reason: "\uD800" }, { junk: "x".repeat(17000) }, null]) {
      expect((await post(approve, body)).status).toBe(400);
    }
    expect((await post(reject, {}, "not-an-id")).status).toBe(400);
    expect((await post(approve, {}, id, { "Sec-Fetch-Site": "cross-site" })).status).toBe(400);
    expect((await post(approve, {}, id, { "Content-Type": "text/plain" })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns the frozen contract for either decision and keeps same-action retries stable", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: approved }).mockResolvedValueOnce({ data: approved })
      .mockResolvedValueOnce({ data: rejected });
    const first = await post(approve, { reason: "Reviewed" }, id.toUpperCase());
    const repeat = await post(approve);
    expect(first.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await first.json();
    expect(body.data).not.toHaveProperty("owner");
    expect(routes.approve.response.parse(body).data).toEqual(routes.approve.response.parse(await repeat.json()).data);
    expect(body.data.requestId).toBe(requestId);
    const [approveRpc, approveProof] = mocks.rpc.mock.calls[0];
    expect(approveRpc).toBe("mutate_my_request_with_proof");
    expect(JSON.parse(approveProof.p_payload)).toMatchObject({
      operation: "decide", scope: "afteryou.request_writes.v1", owner, id, decision: "APPROVED", reason: "Reviewed",
    });
    expect(approveProof.p_signature).toMatch(/^[a-f0-9]{64}$/);
    expect(routes.reject.response.parse(await (await post(reject)).json()).data.requestId).toBeNull();
    const [rejectRpc, rejectProof] = mocks.rpc.mock.calls[2];
    expect(rejectRpc).toBe("mutate_my_request_with_proof");
    expect(JSON.parse(rejectProof.p_payload)).toMatchObject({
      operation: "decide", scope: "afteryou.request_writes.v1", owner, id, decision: "REJECTED", reason: null,
    });
  });

  it("maps missing and conflicting rows without disclosing provider errors or returning partial success", async () => {
    for (const [code, status] of [["PT404", 404], ["PT409", 409], ["PGRST202", 503], ["55P03", 503]]) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { code, message: "private provider details" } });
      const result = await post(approve);
      expect(result.status).toBe(status);
      expect(await result.text()).not.toContain("private provider details");
    }
  });

  it("fails closed on contradictory or foreign RPC results", async () => {
    for (const data of [{ ...approved, owner: other }, { ...approved, requestId: null },
      { ...approved, recommendation: { ...approved.recommendation, id: other } }, rejected]) {
      mocks.rpc.mockResolvedValueOnce({ data });
      expect((await post(approve)).status).toBe(503);
    }
  });
});
