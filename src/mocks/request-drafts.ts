import { Id } from "@/lib/contracts";
import { DraftApproval, SaveRequestDraft, type RequestDraft } from "@/lib/requests/draft-contract";
import { MockApiError, type MockState } from "./state";

export function readMockRequestDraft(state: MockState, id: string): RequestDraft {
  state.requireAuth();
  const request = Id.safeParse(id).success ? state.requests.find(item => item.id === id) : undefined;
  const rec = state.recommendations.find(item => item.id === request?.recommendationId);
  if (!request || request.status !== "PREPARED" || rec?.status !== "APPROVED") throw new MockApiError("NOT_FOUND", 404);
  // Older tab sessions have existing prepared records without a T5 approval snapshot.
  const approval = state.requestApprovals[id] ?? DraftApproval.parse({
    requestId: request.id, serviceId: request.serviceId, serviceName: state.services.find(service => service.id === request.serviceId)?.name ?? "Synthetic service",
    action: request.action, rationale: "Approval context was not recorded in this older synthetic session.",
    evidenceIds: [], preparedAt: request.preparedAt, status: "PREPARED",
  });
  return { approval, draft: state.requestDrafts[id] ?? null };
}

export function saveMockRequestDraft(state: MockState, id: string, input: unknown): RequestDraft {
  const current = readMockRequestDraft(state, id);
  const parsed = SaveRequestDraft.safeParse(input);
  if (!parsed.success) throw new MockApiError("VALIDATION", 400);
  const { subject, body, expectedVersion } = parsed.data;
  if (current.draft?.subject === subject && current.draft.body === body) return current;
  const version = current.draft?.version ?? 0;
  if (version !== expectedVersion) throw new MockApiError("CONFLICT", 409);
  const draft = { subject, body, version: version + 1 };
  state.requestDrafts[id] = draft;
  return { approval: current.approval, draft };
}
