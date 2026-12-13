import { Id } from "@/lib/contracts";
import { HANDOFF_DETAIL, HandoffInput, readHandoffVersion } from "@/lib/requests/handoff";
import { MockApiError, type MockState } from "./state";

export function recordMockHandoff(state: MockState, id: string, input: unknown, ifMatch: string | null) {
  state.requireAuth();
  if (!Id.safeParse(id).success) throw new MockApiError("NOT_FOUND", 404);
  const parsed = HandoffInput.safeParse(input);
  if (!parsed.success) throw new MockApiError("VALIDATION", 400);
  if (parsed.data.channel !== "USER_HANDOFF") throw new MockApiError("VALIDATION", 422);
  const version = readHandoffVersion(ifMatch);
  if (version === null) throw new MockApiError("VALIDATION", 400);
  const request = state.requests.find(item => item.id === id);
  const rec = state.recommendations.find(item => item.id === request?.recommendationId);
  const approval = state.requestApprovals[id];
  if (!request || request.status !== "PREPARED" || request.submittedAt !== null || rec?.status !== "APPROVED" ||
      !approval || rec.decidedAt !== approval.preparedAt || rec.action !== approval.action || request.action !== approval.action) {
    throw new MockApiError("NOT_FOUND", 404);
  }
  if (state.requestDrafts[id]?.version !== version) throw new MockApiError("CONFLICT", 409);
  const service = state.services.find(item => item.id === approval.serviceId);
  if (!service) throw new MockApiError("NOT_FOUND", 404);
  if (approval.action !== "ACCESS" && (service.isEssential || state.preferences.protectedServiceIds.includes(service.id))) {
    throw new MockApiError("FORBIDDEN", 403);
  }
  const key = parsed.data.idempotencyKey;
  const receipts = state.requestHandoffs[id] ?? [];
  const previous = receipts.find(item => item.version === version || item.key === key);
  if (previous && (previous.version !== version || previous.key !== key)) throw new MockApiError("CONFLICT", 409);
  if (!previous) {
    state.requestHandoffs[id] = [...receipts, { version, key }];
    request.idempotencyKey = key;
    request.timeline.push({
      id: crypto.randomUUID(), at: new Date().toISOString(), status: "PREPARED", detail: HANDOFF_DETAIL, simulated: true,
    });
  }
  return { ...request, idempotencyKey: key };
}
