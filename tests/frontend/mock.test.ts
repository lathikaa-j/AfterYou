import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { createHandlers } from "../../src/mocks/handlers";
import { MockState } from "../../src/mocks/state";
import { routes, errorEnvelope } from "../../src/lib/contracts";
let state = new MockState();
const server = setupServer(...createHandlers(state));
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => { state = new MockState(); server.resetHandlers(...createHandlers(state)); });
const call = async (path: string, method = "GET", input?: unknown) => {
  const response = await fetch(`http://localhost${path}`, { method, headers: { "Content-Type": "application/json" }, body: input === undefined ? undefined : JSON.stringify(input) });
  return { status: response.status, body: await response.json() };
};
const signIn = () => call("/api/mock/auth/sign-in", "POST", { identity: "synthetic-user" });
describe("stateful mock HTTP API", () => {
  it("derives dashboard counts from synthetic records", async () => {
    await signIn();
    const initial = (await call("/api/dashboard")).body.data.services;
    const imported = await call("/api/discovery/import", "POST", { sourceType: "MANUAL", items: [{ sourceLabel: "New synthetic service", observedAt: "2026-01-01T00:00:00Z", excerpt: "Synthetic account evidence" }] });
    expect((await call("/api/dashboard")).body.data.services).toBe(initial);
    await call("/api/discovery/analyse", "POST", { evidenceIds: [imported.body.data.evidence[0].id] });
    expect((await call("/api/dashboard")).body.data.services).toBe(initial + 1);
    await call("/api/mock/scenario", "POST", { scenario: "empty" });
    expect((await call("/api/dashboard")).body.data).toEqual({ services: 0, recommendationsPending: 0, requestsOpen: 0, requestsCompanyConfirmed: 0 });
  });
  it("requires synthetic sign-in and validates input", async () => {
    const unauthorized = await call("/api/dashboard"); expect(unauthorized.status).toBe(401); expect(errorEnvelope.safeParse(unauthorized.body).success).toBe(true);
    expect((await call("/api/mock/auth/sign-in", "POST", { identity: "wrong" })).status).toBe(400);
    const signed = await signIn(); expect(routes.signIn.response.safeParse(signed.body).success).toBe(true);
    expect(routes.session.response.safeParse((await call("/api/mock/auth/session")).body).success).toBe(true);
    expect(routes.signOut.response.safeParse((await call("/api/mock/auth/sign-out", "POST")).body).success).toBe(true); expect((await call("/api/dashboard")).status).toBe(401);
  });
  it("runs the connected synthetic journey", async () => {
    await signIn();
    const imported = await call("/api/discovery/import", "POST", { sourceType: "EMAIL", items: [{ sourceLabel: "Northstar Careers", observedAt: "2026-01-01T00:00:00Z", excerpt: "Synthetic registration email" }] });
    expect(imported.status).toBe(202); expect(routes.import.response.safeParse(imported.body).success).toBe(true);
    const evidenceId = imported.body.data.evidence[0].id;
    const discovered = await call("/api/discovery/analyse", "POST", { evidenceIds: [evidenceId] }); expect(routes.discovery.response.safeParse(discovered.body).success).toBe(true);
    const jobId = discovered.body.data.job.id;
    const firstPoll = await call(`/api/jobs/${jobId}`); expect(firstPoll.body.data.status).toBe("RUNNING");
    const secondPoll = await call(`/api/jobs/${jobId}`); expect(secondPoll.body.data.status).toBe("SUCCEEDED"); expect(routes.job.response.safeParse(secondPoll.body).success).toBe(true);
    expect(routes.health.response.safeParse((await call("/api/health")).body).success).toBe(true);
    expect(routes.services.response.safeParse((await call("/api/services")).body).success).toBe(true);
    const serviceId = secondPoll.body.data.resultRefs[0].id;
    expect(routes.service.response.safeParse((await call(`/api/services/${serviceId}`)).body).success).toBe(true);
    const policy = await call("/api/policies/analyse", "POST", { serviceId }); expect(routes.policy.response.safeParse(policy.body).success).toBe(true); expect(state.findings[0].classification).toBe("DECLARED");
    const policyResult = await call(`/api/policies/${serviceId}`); expect(routes.policyResult.response.safeParse(policyResult.body).success).toBe(true);
    const generated = await call("/api/recommendations/generate", "POST", { serviceIds: [serviceId] }); expect(routes.generate.response.safeParse(generated.body).success).toBe(true);
    const recId = generated.body.data.job.resultRefs[0].id;
    const approved = await call(`/api/recommendations/${recId}/approve`, "POST", {}); expect(routes.approve.response.safeParse(approved.body).success).toBe(true);
    expect(routes.recommendations.response.safeParse((await call("/api/recommendations")).body).success).toBe(true);
    const requestId = approved.body.data.requestId;
    expect(routes.requests.response.safeParse((await call("/api/requests")).body).success).toBe(true);
    expect(routes.request.response.safeParse((await call(`/api/requests/${requestId}`)).body).success).toBe(true);
    const repeatedApproval = await call(`/api/recommendations/${recId}/approve`, "POST", {}); expect(repeatedApproval.body.data.requestId).toBe(requestId); expect(state.requests).toHaveLength(1);
    const execution = await call(`/api/requests/${requestId}/execute`, "POST", { idempotencyKey: "unique-key-1", channel: "SUPPORTED_EXTERNAL" }); expect(routes.execute.response.safeParse(execution.body).success).toBe(true); expect(execution.body.data.status).toBe("SUBMITTED");
    const repeatedExecution = await call(`/api/requests/${requestId}/execute`, "POST", { idempotencyKey: "unique-key-1", channel: "SUPPORTED_EXTERNAL" }); expect(repeatedExecution.body.data.timeline).toHaveLength(execution.body.data.timeline.length);
    const response = await call(`/api/requests/${requestId}/responses`, "POST", { receivedAt: "2026-01-02T00:00:00Z", body: "We have completed your request." }); expect(routes.response.response.safeParse(response.body).success).toBe(true); expect(response.body.data.request.status).toBe("COMPANY_CONFIRMED");
    expect(routes.job.response.safeParse((await call(`/api/jobs/${response.body.data.analysis.job.id}`)).body).success).toBe(true);
    const dashboard = await call("/api/dashboard"); expect(routes.dashboard.response.safeParse(dashboard.body).success).toBe(true); expect(dashboard.body.data.requestsCompanyConfirmed).toBe(1);
  });
  it("handles rejection, invalid execution, preferences and empty lists", async () => {
    await signIn(); expect((await call("/api/requests/not-found/execute", "POST", { idempotencyKey: "unique-key-2", channel: "SUPPORTED_EXTERNAL" })).status).toBe(404);
    state.requests.push({ id: "00000000-0000-4000-8000-000000000333", recommendationId: state.recommendations[1].id, serviceId: state.services[1].id, action: "ACCESS", status: "PREPARED", preparedAt: "2026-01-01T00:00:00Z", submittedAt: null, confirmedAt: null, timeline: [], idempotencyKey: null });
    expect((await call("/api/requests/00000000-0000-4000-8000-000000000333/execute", "POST", { idempotencyKey: "unique-key-2", channel: "SUPPORTED_EXTERNAL" })).status).toBe(409);
    const id = state.recommendations[1].id; const rejected = await call(`/api/recommendations/${id}/reject`, "POST", {}); expect(routes.reject.response.safeParse(rejected.body).success).toBe(true); expect(rejected.body.data.requestId).toBeNull(); expect((await call(`/api/recommendations/${id}/approve`, "POST", {})).status).toBe(409);
    expect(routes.preferences.response.safeParse((await call("/api/preferences")).body).success).toBe(true);
    const patched = await call("/api/preferences", "PATCH", { notifyOnResponse: false }); expect(routes.updatePreferences.response.safeParse(patched.body).success).toBe(true); expect(patched.body.data.notifyOnResponse).toBe(false);
    expect((await call("/api/preferences", "PATCH", { protectedServiceIds: "bad" })).status).toBe(400);
    const empty = await call("/api/mock/scenario", "POST", { scenario: "empty" }); expect(routes.mockScenario.response.safeParse(empty.body).success).toBe(true);
    expect((await call("/api/services")).body.data.items).toHaveLength(0); expect((await call("/api/dashboard")).body.data.services).toBe(0);
  });
  it("returns rate-limit and AI failure envelopes", async () => {
    await signIn(); state.scenario = "rate-limit"; const limited = await call("/api/recommendations/generate", "POST", { serviceIds: [state.services[0].id] }); expect(limited.status).toBe(429); expect(errorEnvelope.safeParse(limited.body).success).toBe(true);
    state.scenario = "ai-failure"; expect((await call("/api/recommendations/generate", "POST", { serviceIds: [state.services[0].id] })).status).toBe(503);
  });
  it("reports a terminal asynchronous job failure", async () => {
    await signIn(); const generated = await call("/api/recommendations/generate", "POST", { serviceIds: [state.services[0].id] }); const id = generated.body.data.job.id;
    state.scenario = "job-failure"; await call(`/api/jobs/${id}`); const failed = await call(`/api/jobs/${id}`); expect(failed.body.data.status).toBe("FAILED"); expect(failed.body.data.error.code).toBe("AI_UNAVAILABLE"); expect(routes.job.response.safeParse(failed.body).success).toBe(true);
  });
});
