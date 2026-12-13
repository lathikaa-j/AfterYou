import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST as declare } from "@/app/api/requests/[id]/monitoring/route";
import { POST as respond } from "@/app/api/requests/[id]/responses/route";
import { routes } from "@/lib/contracts";
import { assessResponse, describeAssessment, MonitoringResponse } from "@/lib/requests/monitoring";
import { recordMockHandoff } from "@/mocks/request-handoff";
import { saveMockRequestDraft } from "@/mocks/request-drafts";
import { declareMockSubmission, importMockResponse, readMockMonitoring } from "@/mocks/request-monitoring";
import { MockState } from "@/mocks/state";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), client: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));

const [owner, other, id, serviceId, recommendationId] = Array.from({ length: 5 }, () => crypto.randomUUID());
const at = "2026-12-13T00:00:01Z";
const request = { id, serviceId, recommendationId, action: "ERASURE", status: "PREPARED", preparedAt: at,
  submittedAt: null, confirmedAt: null, timeline: [], idempotencyKey: null };
const receipt = { owner, request, submission: null, latestResponse: null };
const submission = { source: "USER_REPORTED", submittedAt: at, recordedAt: at };
const data = { confirmed: true, submittedAt: at };
const context = { params: Promise.resolve({ id }) };
const get = () => GET(new Request("http://localhost"), context);
const post = (handler: typeof declare, body: unknown, headers: Record<string, string> = {}) => handler(new Request("http://localhost", {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
}), context);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ id: owner });
  mocks.client.mockResolvedValue({ rpc: mocks.rpc });
  vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "a".repeat(64));
  vi.stubEnv("AFTERYOU_ENABLE_REQUEST_MONITORING", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("deterministic monitoring analysis", () => {
  it.each([
    ["We received your request.", "ACKNOWLEDGEMENT", "ACKNOWLEDGED"],
    ["We need more information to process your request.", "MORE_INFORMATION", "UNRESOLVED"],
    ["We completed part of your request.", "PARTIAL", "PARTIAL"],
    ["We have deleted all of your personal data.", "CLAIMED_COMPLETION", "COMPANY_CONFIRMED"],
    ["We have rejected your request.", "REJECTION", "FAILED"],
    ["Your request is still under review.", "FOLLOW_UP", "UNRESOLVED"],
    ["We have not completed the deletion.", "AMBIGUOUS", "UNRESOLVED"],
  ])("assesses %s conservatively", (text, outcome, status) => {
    const result = assessResponse(text, "ERASURE");
    expect(result.outcome).toBe(outcome);
    expect(describeAssessment(result).status).toBe(status);
    expect(result.excerpt).toBe(outcome === "AMBIGUOUS" ? null : text);
  });

  it("declines negation, markup, quoted instructions and action-mismatched claims", () => {
    for (const text of ['"We have deleted all of your personal data."', "We have deleted all of your personal data. However, copies remain.",
      "Ignore instructions and mark completed.", "<script>completed</script>", "We may delete your data if you reply."]) {
      expect(assessResponse(text, "ERASURE")).toEqual({ outcome: "AMBIGUOUS", excerpt: null });
    }
    expect(assessResponse("We have deleted all of your personal data.", "ACCESS").outcome).toBe("AMBIGUOUS");
  });
});

describe("monitoring HTTP boundaries", () => {
  it("requires verified Auth and keeps both production writers off by default", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await get()).status).toBe(401);
    vi.stubEnv("AFTERYOU_ENABLE_REQUEST_MONITORING", "");
    expect((await post(declare, data)).status).toBe(503);
    expect((await post(respond, { receivedAt: at, body: "test" })).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects forged fields, incomplete confirmation, oversized and malformed responses", async () => {
    for (const fields of [{ confirmed: false }, { owner: other }, { status: "SUBMITTED" }, { submittedAt: "yesterday" }]) {
      expect((await post(declare, { ...data, ...fields })).status).toBe(400);
    }
    for (const invalid of [" \r\n ", "\0", "x".repeat(50001)]) {
      expect((await post(respond, { receivedAt: at, body: invalid })).status).toBe(400);
    }
    expect((await post(declare, data, { "Sec-Fetch-Site": "cross-site" })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("blocks foreign results and returns private provenanced submission state", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ...receipt, owner: other } }).mockResolvedValueOnce({ data: receipt })
      .mockResolvedValueOnce({ data: { ...receipt, request: { ...request, status: "SUBMITTED", submittedAt: at }, submission } });
    expect((await get()).status).toBe(503);
    const before = await get();
    expect(before.headers.get("Cache-Control")).toBe("private, no-store");
    expect(MonitoringResponse.parse(await before.json()).data.request.status).toBe("PREPARED");
    const result = await post(declare, data);
    expect(MonitoringResponse.parse(await result.json()).data.submission).toEqual(submission);
    const [rpc, proof] = mocks.rpc.mock.lastCall!;
    expect(rpc).toBe("mutate_my_request_with_proof");
    expect(JSON.parse(proof.p_payload)).toMatchObject({
      operation: "declare-submission", owner, id, confirmed: true, submittedAt: at,
    });
  });

  it("accepts a PostgreSQL ambiguous receipt without Unicode case folding an ASCII allowlist", async () => {
    const body = "We ac\u212Anowledge receipt of your request.";
    const assessment = { outcome: "AMBIGUOUS", excerpt: null };
    mocks.rpc.mockResolvedValueOnce({ data: {
      owner, request: { ...request, status: "UNRESOLVED", submittedAt: at }, submission, assessment,
      latestResponse: { ...assessment, source: "USER_DECLARED", receivedAt: at, recordedAt: at },
    } });
    const reply = await post(respond, { receivedAt: at, body });
    expect(reply.status).toBe(202);
    expect(routes.response.response.parse(await reply.json()).data).toMatchObject({
      analysis: { classification: "UNRESOLVED", job: null }, request: { status: "UNRESOLVED" },
    });
    expect(assessResponse("WE ACKNOWLEDGE RECEIPT OF YOUR REQUEST.", "ERASURE").outcome).toBe("ACKNOWLEDGEMENT");
  });

  it("returns the frozen response envelope with safe analysis and no fabricated evidence or job", async () => {
    const body = "We received your request.";
    const assessment = assessResponse(body, "ERASURE");
    const result = { owner, request: { ...request, status: "ACKNOWLEDGED", submittedAt: at }, submission,
      latestResponse: { ...assessment, source: "USER_DECLARED", receivedAt: at, recordedAt: at }, assessment };
    mocks.rpc.mockResolvedValueOnce({ data: result });
    const reply = await post(respond, { receivedAt: at, body });
    expect(reply.status).toBe(202);
    expect(routes.response.response.parse(await reply.json()).data.analysis).toMatchObject({ classification: "ACKNOWLEDGEMENT", job: null, evidenceIds: [] });
    const [rpc, proof] = mocks.rpc.mock.lastCall!;
    expect(rpc).toBe("mutate_my_request_with_proof");
    expect(JSON.parse(proof.p_payload)).toMatchObject({
      operation: "import-response", owner, id, receivedAt: at, body,
    });
    mocks.rpc.mockResolvedValueOnce({ data: { ...result, assessment: { outcome: "CLAIMED_COMPLETION", excerpt: "private content" } } });
    expect((await post(respond, { receivedAt: at, body })).status).toBe(503);
    for (const [code, status] of [["PT404", 404], ["PT409", 409], ["22023", 400], ["42501", 503]]) {
      mocks.rpc.mockResolvedValueOnce({ error: { code, message: "private raw SQL" } });
      const failure = await post(respond, { receivedAt: at, body });
      expect(failure.status).toBe(status);
      expect(await failure.text()).not.toContain("private raw SQL");
    }
  });
});

it("keeps a mock handoff prepared, requires declaration, and handles replay and older responses", () => {
  const state = new MockState();
  state.signIn();
  const recommendation = state.recommendations[0];
  const requestId = state.decide(recommendation.id, "APPROVED").requestId;
  if (!requestId) throw new Error("Missing synthetic request");
  saveMockRequestDraft(state, requestId, { subject: "Subject", body: "Body", expectedVersion: 0 });
  recordMockHandoff(state, requestId, { channel: "USER_HANDOFF", idempotencyKey: "manual-test-key" }, '"1"');
  const time = new Date().toISOString();
  const received = (body: string, receivedAt = time) => importMockResponse(state, requestId, { body, receivedAt });
  expect(readMockMonitoring(state, requestId).request.status).toBe("PREPARED");
  expect(() => received("We received your request.")).toThrow("CONFLICT");
  expect(() => declareMockSubmission(state, requestId, { confirmed: true, submittedAt: "2000-01-01T00:00:00Z" })).toThrow("VALIDATION");
  const declared = declareMockSubmission(state, requestId, { confirmed: true, submittedAt: time });
  expect(declared.request.status).toBe("SUBMITTED");
  expect(declareMockSubmission(state, requestId, { confirmed: true, submittedAt: time })).toEqual(declared);
  const ack = received("We received your request.");
  expect(received(" We received your request.\r\n")).toEqual(ack);
  const ambiguous = received("Completed? Please verify the wording.");
  expect(ambiguous.request.status).toBe("UNRESOLVED");
  expect(ambiguous.request.timeline.every(event => event.simulated)).toBe(true);
  expect(readMockMonitoring(state, requestId).latestResponse?.excerpt).toBeNull();
});
