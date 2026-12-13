import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/requests/[id]/execute/route";
import { routes } from "@/lib/contracts";
import { HANDOFF_DETAIL } from "@/lib/requests/handoff";
import { recordMockHandoff } from "@/mocks/request-handoff";
import { saveMockRequestDraft } from "@/mocks/request-drafts";
import { MockState } from "@/mocks/state";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), client: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));

const [owner, foreign, id, serviceId, recommendationId, eventId] = Array.from({ length: 6 }, () => crypto.randomUUID());
const at = "2026-12-13T00:00:00Z";
const input = { channel: "USER_HANDOFF", idempotencyKey: "test-manual-key" };
const receipt = { owner, id, serviceId, recommendationId, action: "ACCESS", status: "PREPARED",
  preparedAt: at, submittedAt: null, confirmedAt: null, idempotencyKey: input.idempotencyKey,
  timeline: [{ id: eventId, at, status: "PREPARED", detail: HANDOFF_DETAIL, simulated: false }],
};
const send = (data: unknown = input, headers: Record<string, string> = {}, requestId = id) => POST(new Request("http://localhost", {
  method: "POST", headers: { "Content-Type": "application/json", "If-Match": '"1"', ...headers }, body: JSON.stringify(data),
}), { params: Promise.resolve({ id: requestId }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ id: owner });
  mocks.client.mockResolvedValue({ rpc: mocks.rpc });
  vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "a".repeat(64));
  vi.stubEnv("AFTERYOU_ENABLE_REQUEST_HANDOFF", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("manual handoff API", () => {
  it("requires verified Auth and leaves production recording disabled by default", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await send()).status).toBe(401);
    vi.stubEnv("AFTERYOU_ENABLE_REQUEST_HANDOFF", "");
    expect((await send()).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
    vi.stubEnv("AFTERYOU_ENABLE_REQUEST_HANDOFF", "true");
    vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "");
    expect((await send()).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects external delivery, injected destinations and invalid review versions", async () => {
    expect((await send({ ...input, channel: "SUPPORTED_EXTERNAL" })).status).toBe(422);
    expect((await send(input, {}, "not-an-id")).status).toBe(404);
    for (const version of ["*", "0", 'W/"1"', '"0"', '"2147483648"', '"1", "2"', ""]) {
      expect((await send(input, { "If-Match": version })).status).toBe(400);
    }
    for (const destination of ["https://company.invalid", "javascript:alert(1)", "http://127.0.0.1", "https://user:pass@company.invalid", "mailto:x@company.invalid"]) {
      expect((await send({ ...input, destination })).status).toBe(400);
    }
    for (const fields of [{ owner: foreign }, { status: "SUBMITTED" }, { action: "DELETE_ACCOUNT" }, { padding: "x".repeat(2200) }]) {
      expect((await send({ ...input, ...fields })).status).toBe(400);
    }
    expect((await send(input, { "Sec-Fetch-Site": "cross-site" })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("forwards only the reviewed revision and key, and validates the unsent receipt", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: receipt });
    const response = await send(input, { "If-Match": '"2"' });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const raw = await response.json();
    expect(raw.data).not.toHaveProperty("owner");
    expect(routes.execute.response.parse(raw).data).toMatchObject({ status: "PREPARED", submittedAt: null });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    const [rpc, proof] = mocks.rpc.mock.calls[0];
    expect(rpc).toBe("mutate_my_request_with_proof");
    expect(JSON.parse(proof.p_payload)).toMatchObject({
      operation: "handoff", owner, id, draftVersion: 2, idempotencyKey: input.idempotencyKey,
    });
    for (const invalid of [{ ...receipt, owner: foreign }, { ...receipt, id: foreign },
      { ...receipt, submittedAt: at }, { ...receipt, timeline: [] },
      { ...receipt, timeline: [{ ...receipt.timeline[0], simulated: true }] },
      { ...receipt, timeline: [{ ...receipt.timeline[0], status: "SUBMITTED" }] }]) {
      mocks.rpc.mockResolvedValueOnce({ data: invalid });
      expect((await send()).status).toBe(503);
    }
  });

  it("reports missing approval, protection, conflict and unavailable persistence without raw errors", async () => {
    for (const [code, status] of [["PT404", 404], ["PT403", 403], ["PT409", 409], ["42501", 503], ["55P03", 503]]) {
      mocks.rpc.mockResolvedValueOnce({ error: { code, message: "private details" } });
      const response = await send();
      expect(response.status).toBe(status);
      expect(await response.text()).not.toContain("private details");
    }
  });
});

describe("synthetic handoff", () => {
  it("requires an approved saved revision and records one unsent event per revision", () => {
    const state = new MockState();
    const rec = state.recommendations[0];
    expect(() => recordMockHandoff(state, id, input, '"1"')).toThrow("UNAUTHORISED");
    state.signIn();
    expect(() => recordMockHandoff(state, id, input, '"1"')).toThrow("NOT_FOUND");
    const prepared = state.decide(rec.id, "APPROVED").requestId;
    if (!prepared) throw new Error("Fixture was not approved");
    const record = (version = '"1"', key = input.idempotencyKey) => recordMockHandoff(state, prepared, { ...input, idempotencyKey: key }, version);
    expect(() => record()).toThrow("CONFLICT");
    const text = { subject: "Synthetic request", body: "Synthetic draft" };
    saveMockRequestDraft(state, prepared, { ...text, expectedVersion: 0 });
    const service = state.services.find(item => item.id === rec.serviceId);
    if (!service) throw new Error("Missing service");
    state.preferences.protectedServiceIds = [service.id];
    expect(() => record()).toThrow("FORBIDDEN");
    state.preferences.protectedServiceIds = [];
    service.isEssential = true;
    expect(() => record()).toThrow("FORBIDDEN");
    service.isEssential = false;
    const first = record();
    expect(first.status).toBe("PREPARED");
    expect(first.submittedAt).toBeNull();
    expect(record().timeline).toHaveLength(2);
    expect(() => record('"1"', "other-test-key")).toThrow("CONFLICT");
    saveMockRequestDraft(state, prepared, { ...text, subject: "Reviewed update", expectedVersion: 1 });
    expect(() => record()).toThrow("CONFLICT");
    expect(() => record('"2"')).toThrow("CONFLICT");
    expect(record('"2"', "other-test-key").timeline).toHaveLength(3);
    rec.status = "REJECTED";
    expect(() => record('"2"', "other-test-key")).toThrow("NOT_FOUND");
  });
});
