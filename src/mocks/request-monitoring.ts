import { Id } from "@/lib/contracts";
import {
  assessResponse, CompanyResponseInput, describeAssessment, type Monitoring, normalizeResponse, RESPONSE_DETAIL,
  SubmissionInput, SUBMISSION_DETAIL, toResponseAnalysis,
} from "@/lib/requests/monitoring";
import { MockApiError, type MockState } from "./state";

function ownedRequest(state: MockState, id: string) {
  state.requireAuth();
  const request = Id.safeParse(id).success ? state.requests.find(item => item.id === id) : undefined;
  const recommendation = state.recommendations.find(item => item.id === request?.recommendationId);
  const approval = state.requestApprovals[id];
  if (!request || recommendation?.status !== "APPROVED" || !approval || recommendation.action !== approval.action ||
      recommendation.decidedAt !== approval.preparedAt || request.action !== approval.action) {
    throw new MockApiError("NOT_FOUND", 404);
  }
  return request;
}

function latestResponse(state: MockState, id: string): Monitoring["latestResponse"] {
  const latest = [...(state.requestResponses[id] ?? [])].reverse()
    .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))[0];
  if (!latest) return null;
  const { source, receivedAt, recordedAt, outcome, excerpt } = latest;
  return { source, receivedAt, recordedAt, outcome, excerpt };
}

export function readMockMonitoring(state: MockState, id: string): Monitoring {
  const request = ownedRequest(state, id);
  const submission = state.requestSubmissions[id] ?? null;
  const latest = latestResponse(state, id);
  const status = latest ? describeAssessment(latest).status : submission ? "SUBMITTED" : "PREPARED";
  return { request: { ...request, status, submittedAt: submission?.submittedAt ?? null, confirmedAt: null,
    timeline: request.timeline.filter(event => submission || event.status === "PREPARED") }, submission, latestResponse: latest };
}

export function declareMockSubmission(state: MockState, id: string, input: unknown) {
  const request = ownedRequest(state, id);
  const parsed = SubmissionInput.safeParse(input);
  if (!parsed.success) throw new MockApiError("VALIDATION", 400);
  if (request.action === "LOCAL_CLEANUP" || request.action === "REVOKE_PERMISSION") throw new MockApiError("CONFLICT", 409);
  const time = Date.parse(parsed.data.submittedAt);
  if (!Number.isFinite(time) || time < Date.parse(request.preparedAt) || time > Date.now()) throw new MockApiError("VALIDATION", 400);
  const existing = state.requestSubmissions[id];
  if (existing) {
    if (Date.parse(existing.submittedAt) !== time) throw new MockApiError("CONFLICT", 409);
  } else {
    const recordedAt = new Date().toISOString();
    const submittedAt = new Date(time).toISOString();
    state.requestSubmissions[id] = { source: "USER_REPORTED", submittedAt, recordedAt };
    request.status = "SUBMITTED";
    request.submittedAt = submittedAt;
    request.confirmedAt = null;
    request.timeline = request.timeline.filter(event => event.status === "PREPARED");
    request.timeline.push({ id: crypto.randomUUID(), at: recordedAt, status: "SUBMITTED", detail: SUBMISSION_DETAIL, simulated: true });
  }
  return readMockMonitoring(state, id);
}

export function importMockResponse(state: MockState, id: string, input: unknown) {
  const request = ownedRequest(state, id);
  const submission = state.requestSubmissions[id];
  if (!submission) throw new MockApiError("CONFLICT", 409);
  const parsed = CompanyResponseInput.safeParse(input);
  if (!parsed.success) throw new MockApiError("VALIDATION", 400);
  const time = Date.parse(parsed.data.receivedAt);
  if (!Number.isFinite(time) || time < Date.parse(submission.submittedAt) || time > Date.now()) throw new MockApiError("VALIDATION", 400);
  const body = normalizeResponse(parsed.data.body);
  const previous = state.requestResponses[id] ?? [];
  const existing = previous.find(item => item.body === body);
  if (existing && Date.parse(existing.receivedAt) !== time) throw new MockApiError("CONFLICT", 409);
  const assessment = existing ?? assessResponse(body, request.action);
  if (!existing) {
    const recordedAt = new Date().toISOString();
    state.requestResponses[id] = [...previous, {
      ...assessment, body, recordedAt, receivedAt: new Date(time).toISOString(), source: "USER_DECLARED",
    }];
    request.timeline.push({ id: crypto.randomUUID(), at: recordedAt, status: describeAssessment(assessment).status,
      detail: RESPONSE_DETAIL, simulated: true });
  }
  const projected = readMockMonitoring(state, id).request;
  request.status = projected.status;
  return { analysis: toResponseAnalysis(id, assessment), request: projected };
}
