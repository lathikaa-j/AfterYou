import { http, HttpResponse, delay } from "msw";
import { mockState, MockApiError, type MockState } from "./state";
import { DecisionInput } from "@/lib/contracts";
import { readMockRequestDraft, saveMockRequestDraft } from "./request-drafts";
import { recordMockHandoff } from "./request-handoff";
import { declareMockSubmission, importMockResponse, readMockMonitoring } from "./request-monitoring";

const ok = (data: unknown, status = 200) => HttpResponse.json({ data, error: null, meta: { requestId: crypto.randomUUID(), simulated: true } }, { status });
const fail = (code: string, status: number) => HttpResponse.json({ data: null, error: { code, message: code, ...(status === 429 ? { retryAfterSeconds: 2 } : {}) }, meta: { requestId: crypto.randomUUID(), simulated: true } }, { status, headers: status === 429 ? { "Retry-After": "2" } : {} });
const list = <T>(items: T[], request: Request) => { const url = new URL(request.url); const limit = Number(url.searchParams.get("limit") || 20); const cursor = Number(url.searchParams.get("cursor") || 0); if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(cursor) || cursor < 0) throw new MockApiError("VALIDATION", 400); const pageItems = items.slice(cursor, cursor + limit); return { items: pageItems, page: { cursor: cursor + limit < items.length ? String(cursor + limit) : null, limit, hasMore: cursor + limit < items.length } }; };
const handle = (fn: () => unknown | Promise<unknown>, status = 200) => async () => { await delay(40); try { const result = await fn(); if (typeof window !== "undefined") sessionStorage.setItem("afteryou.synthetic.mock", JSON.stringify(mockState)); return ok(result, status); } catch (error) { return error instanceof MockApiError ? fail(error.code, error.status) : fail("INTERNAL", 500); } };
const body = (request: Request) => request.json().catch(() => null);
export function createHandlers(state: MockState = mockState) { return [
  http.get("*/api/health", handle(() => ({ status: "ok" }))),
  http.post("*/api/mock/auth/sign-in", ({ request }) => handle(async () => { const input = await body(request); if (input?.identity !== "synthetic-user") throw new MockApiError("VALIDATION", 400); return state.signIn(); })()),
  http.get("*/api/mock/auth/session", handle(() => state.requireAuth())),
  http.post("*/api/mock/auth/sign-out", handle(() => state.signOut())),
  http.post("*/api/mock/scenario", ({ request }) => handle(async () => state.setScenario(await body(request)))()),
  http.get("*/api/dashboard", handle(() => state.dashboard())),
  http.post("*/api/discovery/import", ({ request }) => handle(async () => state.importEvidence(await body(request)), 202)()),
  http.post("*/api/discovery/analyse", ({ request }) => handle(async () => state.discover(await body(request)), 202)()),
  http.get("*/api/services", ({ request }) => handle(() => { state.requireAuth(); return list(state.scenario === "empty" ? [] : state.services, request); })()),
  http.get("*/api/services/:id", ({ params }) => handle(() => { state.requireAuth(); const item = state.services.find(x => x.id === params.id); if (!item) throw new MockApiError("NOT_FOUND", 404); return item; })()),
  http.post("*/api/policies/analyse", ({ request }) => handle(async () => state.analysePolicy(await body(request)), 202)()),
  http.get("*/api/policies/:serviceId", ({ params }) => handle(() => { state.requireAuth(); const result = state.policies.find(x => x.serviceId === params.serviceId); if (!result) throw new MockApiError("NOT_FOUND", 404); return result; })()),
  http.get("*/api/recommendations", ({ request }) => handle(() => { state.requireAuth(); return list(state.scenario === "empty" ? [] : state.recommendations, request); })()),
  http.post("*/api/recommendations/generate", ({ request }) => handle(async () => state.generate(await body(request)), 202)()),
  http.post("*/api/recommendations/:id/approve", ({ params, request }) => handle(async () => { const input = DecisionInput.safeParse(await body(request)); if (!input.success) throw new MockApiError("VALIDATION", 400); return state.decide(String(params.id), "APPROVED"); })()),
  http.post("*/api/recommendations/:id/reject", ({ params, request }) => handle(async () => { const input = DecisionInput.safeParse(await body(request)); if (!input.success) throw new MockApiError("VALIDATION", 400); return state.decide(String(params.id), "REJECTED"); })()),
  http.get("*/api/requests", ({ request }) => handle(() => { state.requireAuth(); return list(state.scenario === "empty" ? [] : state.requests, request); })()),
  http.get("*/api/requests/:id/draft", ({ params }) => handle(() => readMockRequestDraft(state, String(params.id).toLowerCase()))()),
  http.patch("*/api/requests/:id/draft", ({ params, request }) => handle(async () => saveMockRequestDraft(state, String(params.id).toLowerCase(), await body(request)))()),
  http.get("*/api/requests/:id", ({ params }) => handle(() => { state.requireAuth(); const item = state.requests.find(x => x.id === params.id); if (!item) throw new MockApiError("NOT_FOUND", 404); return item; })()),
  http.post("*/api/requests/:id/execute", ({ params, request }) => handle(async () =>
    recordMockHandoff(state, String(params.id).toLowerCase(), await body(request), request.headers.get("If-Match")))()),
  http.get("*/api/requests/:id/monitoring", ({ params }) => handle(() => readMockMonitoring(state, String(params.id).toLowerCase()))()),
  http.post("*/api/requests/:id/monitoring", ({ params, request }) => handle(async () =>
    declareMockSubmission(state, String(params.id).toLowerCase(), await body(request)))()),
  http.post("*/api/requests/:id/responses", ({ params, request }) => handle(async () =>
    importMockResponse(state, String(params.id).toLowerCase(), await body(request)), 202)()),
  http.get("*/api/preferences", handle(() => { state.requireAuth(); return state.preferences; })),
  http.patch("*/api/preferences", ({ request }) => handle(async () => state.updatePreferences(await body(request)))()),
  http.get("*/api/jobs/:id", ({ params }) => handle(() => state.pollJob(String(params.id)))()),
]; }
export const handlers = createHandlers();

