import { syntheticServices, syntheticRecommendations } from "../../fixtures/synthetic";
import { DiscoveryInput, ExecuteInput, GenerateInput, ImportInput, MockScenarioInput, PolicyInput, PreferencesPatch, ResponseInput } from "@/lib/contracts";
import type { Evidence as EvidenceItem, Finding as FindingItem, Job, PolicyAnalysis as PolicyItem, Preferences as PreferencesItem, PrivacyRequest, Recommendation, ResponseAnalysis as ResponseItem, Service, Session as SessionItem } from "@/lib/contracts";
import { DraftApproval, type SavedRequestDraft } from "@/lib/requests/draft-contract";
const USER = "00000000-0000-4000-8000-000000000001";
const now = () => new Date().toISOString();
export class MockApiError extends Error {
  constructor(public code: "UNAUTHORISED" | "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "AI_UNAVAILABLE", public status: number) { super(code); }
}
export class MockState {
  session: SessionItem | null = null;
  evidence: EvidenceItem[] = [];
  services: Service[] = structuredClone(syntheticServices);
  findings: FindingItem[] = [];
  policies: PolicyItem[] = [];
  recommendations: Recommendation[] = structuredClone(syntheticRecommendations);
  requests: PrivacyRequest[] = [];
  requestApprovals: Partial<Record<string, DraftApproval>> = {};
  requestDrafts: Partial<Record<string, SavedRequestDraft>> = {};
  jobs: Job[] = [];
  preferences: PreferencesItem = { userId: USER, allowExternalAi: false, redactBeforeAi: true, notifyOnResponse: true, protectedServiceIds: [], updatedAt: now() };
  scenario: "normal" | "empty" | "rate-limit" | "ai-failure" | "job-failure" = "normal";
  signIn(): SessionItem { this.session = { userId: USER, email: "synthetic.user@example.invalid", expiresAt: new Date(Date.now() + 3600_000).toISOString() }; return this.session; }
  signOut() { this.session = null; return { signedOut: true as const }; }
  setScenario(input: unknown) { this.requireAuth(); const parsed = MockScenarioInput.safeParse(input); if (!parsed.success) throw new MockApiError("VALIDATION", 400); this.scenario = parsed.data.scenario; return parsed.data; }
  requireAuth(): SessionItem { if (!this.session) throw new MockApiError("UNAUTHORISED", 401); return this.session; }
  guardAi() { if (this.scenario === "rate-limit") throw new MockApiError("RATE_LIMITED", 429); if (this.scenario === "ai-failure") throw new MockApiError("AI_UNAVAILABLE", 503); }
  makeJob(type: Job["type"], refs: Job["resultRefs"]): Job {
    const stamp = now(); const job: Job = { id: crypto.randomUUID(), type, status: "QUEUED", progress: 0, resultRefs: refs, error: null, createdAt: stamp, updatedAt: stamp };
    this.jobs.push(job); return job;
  }
  pollJob(id: string): Job {
    this.requireAuth(); const job = this.jobs.find(x => x.id === id); if (!job) throw new MockApiError("NOT_FOUND", 404);
    if (job.status === "QUEUED") { job.status = "RUNNING"; job.progress = 50; job.updatedAt = now(); }
    else if (job.status === "RUNNING" && this.scenario === "job-failure") { job.status = "FAILED"; job.error = { code: "AI_UNAVAILABLE", message: "Synthetic AI operation failed" }; job.updatedAt = now(); }
    else if (job.status === "RUNNING") { job.status = "SUCCEEDED"; job.progress = 100; job.updatedAt = now(); }
    return job;
  }
  importEvidence(input: unknown) {
    this.requireAuth(); const parsed = ImportInput.safeParse(input); if (!parsed.success) throw new MockApiError("VALIDATION", 400);
    const items = parsed.data.items.map(item => ({ id: crypto.randomUUID(), sourceType: parsed.data.sourceType, sourceLabel: item.sourceLabel, observedAt: item.observedAt, capturedAt: now(), excerpt: item.excerpt, synthetic: true }));
    this.evidence.push(...items); return { evidence: items, job: this.makeJob("DISCOVERY", []) };
  }
  discover(input: unknown) {
    this.requireAuth(); this.guardAi(); const parsed = DiscoveryInput.safeParse(input); if (!parsed.success || parsed.data.evidenceIds.some(id => !this.evidence.some(e => e.id === id))) throw new MockApiError("VALIDATION", 400);
    const refs: Job["resultRefs"] = [];
    for (const evidence of this.evidence.filter(e => parsed.data.evidenceIds.includes(e.id))) {
      const known = this.services.find(s => evidence.sourceLabel.toLowerCase().includes(s.name.toLowerCase()));
      if (known) { if (!known.evidenceIds.includes(evidence.id)) known.evidenceIds.push(evidence.id); refs.push({ kind: "service", id: known.id }); }
      else { const service: Service = { id: crypto.randomUUID(), name: evidence.sourceLabel, relationship: "UNKNOWN", lastObservedAt: evidence.observedAt, evidenceIds: [evidence.id], isEssential: false, summary: "Synthetic discovery; relationship unconfirmed" }; this.services.push(service); refs.push({ kind: "service", id: service.id }); }
    }
    return { job: this.makeJob("DISCOVERY", refs) };
  }
  analysePolicy(input: unknown) {
    this.requireAuth(); this.guardAi(); const parsed = PolicyInput.safeParse(input); if (!parsed.success) throw new MockApiError("VALIDATION", 400);
    const service = this.services.find(s => s.id === parsed.data.serviceId); if (!service) throw new MockApiError("NOT_FOUND", 404);
    const finding: FindingItem = { id: crypto.randomUUID(), serviceId: service.id, claim: "The organisation describes retention; current retention is unverified.", classification: "DECLARED", evidenceIds: service.evidenceIds, source: parsed.data.policyUrl || "Synthetic policy statement", explanation: "Attributed to the organisation.", limitations: "No independent verification of current server-side retention.", observedAt: null, analysedAt: now() };
    this.findings.push(finding); this.policies.push({ serviceId: service.id, policyUrl: parsed.data.policyUrl || null, analysedAt: now(), findings: [finding] });
    return { job: this.makeJob("POLICY", [{ kind: "policy", id: service.id }]) };
  }
  generate(input: unknown) {
    this.requireAuth(); this.guardAi(); const parsed = GenerateInput.safeParse(input); if (!parsed.success) throw new MockApiError("VALIDATION", 400);
    const refs: Job["resultRefs"] = [];
    for (const id of parsed.data.serviceIds) {
      const service = this.services.find(s => s.id === id); if (!service) throw new MockApiError("NOT_FOUND", 404);
      let rec = this.recommendations.find(r => r.serviceId === id && r.status === "PROPOSED");
      if (!rec) { rec = { id: crypto.randomUUID(), serviceId: id, action: service.isEssential ? "NONE" : "ACCESS", rationale: "Synthetic recommendation for human review.", evidenceIds: service.evidenceIds, status: "PROPOSED", createdAt: now(), decidedAt: null }; this.recommendations.push(rec); }
      refs.push({ kind: "recommendation", id: rec.id });
    }
    return { job: this.makeJob("RECOMMENDATIONS", refs) };
  }
  decide(id: string, decision: "APPROVED" | "REJECTED"): { recommendation: Recommendation; requestId: string | null } {
    this.requireAuth(); const rec = this.recommendations.find(x => x.id === id); if (!rec) throw new MockApiError("NOT_FOUND", 404);
    if (rec.status === decision) return { recommendation: rec, requestId: this.requests.find(r => r.recommendationId === id)?.id || null };
    if (rec.status !== "PROPOSED") throw new MockApiError("CONFLICT", 409);
    if (decision === "APPROVED" && rec.action === "NONE") throw new MockApiError("CONFLICT", 409);
    rec.status = decision; rec.decidedAt = now(); if (decision === "REJECTED") return { recommendation: rec, requestId: null };
    const request: PrivacyRequest = { id: crypto.randomUUID(), recommendationId: id, serviceId: rec.serviceId, action: rec.action, status: "PREPARED", preparedAt: rec.decidedAt, submittedAt: null, confirmedAt: null, timeline: [{ id: crypto.randomUUID(), at: rec.decidedAt, status: "PREPARED", detail: "Synthetic request prepared after approval", simulated: true }], idempotencyKey: null };
    this.requests.push(request);
    const approval = DraftApproval.safeParse({
      requestId: request.id, serviceId: request.serviceId, serviceName: this.services.find(service => service.id === request.serviceId)?.name ?? "Synthetic service",
      action: request.action, rationale: rec.rationale, evidenceIds: rec.evidenceIds, preparedAt: request.preparedAt, status: "PREPARED",
    });
    if (approval.success) this.requestApprovals[request.id] = approval.data;
    return { recommendation: rec, requestId: request.id };
  }
  execute(id: string, input: unknown) {
    this.requireAuth(); const parsed = ExecuteInput.safeParse(input); if (!parsed.success) throw new MockApiError("VALIDATION", 400);
    const request = this.requests.find(r => r.id === id); if (!request) throw new MockApiError("NOT_FOUND", 404);
    if (this.recommendations.find(r => r.id === request.recommendationId)?.status !== "APPROVED") throw new MockApiError("CONFLICT", 409);
    if (request.idempotencyKey === parsed.data.idempotencyKey) return request;
    if (request.idempotencyKey || request.status !== "PREPARED") throw new MockApiError("CONFLICT", 409);
    request.idempotencyKey = parsed.data.idempotencyKey;
    if (parsed.data.channel === "SUPPORTED_EXTERNAL") { request.status = "SUBMITTED"; request.submittedAt = now(); request.timeline.push({ id: crypto.randomUUID(), at: request.submittedAt, status: "SUBMITTED", detail: "Simulated external submission only", simulated: true }); }
    else request.timeline.push({ id: crypto.randomUUID(), at: now(), status: "PREPARED", detail: "User handoff only; not submitted", simulated: true });
    return request;
  }
  analyseResponse(id: string, input: unknown) {
    this.requireAuth(); this.guardAi(); const parsed = ResponseInput.safeParse(input); if (!parsed.success) throw new MockApiError("VALIDATION", 400);
    const request = this.requests.find(r => r.id === id); if (!request) throw new MockApiError("NOT_FOUND", 404);
    if (request.status === "PREPARED") throw new MockApiError("CONFLICT", 409);
    const body = parsed.data.body.toLowerCase(); const classification: ResponseItem["classification"] = body.includes("completed") ? "COMPANY_CONFIRMED" : body.includes("partial") ? "PARTIAL" : body.includes("received") ? "ACKNOWLEDGEMENT" : "UNRESOLVED";
    request.status = classification === "ACKNOWLEDGEMENT" ? "ACKNOWLEDGED" : classification; if (classification === "COMPANY_CONFIRMED") request.confirmedAt = parsed.data.receivedAt;
    request.timeline.push({ id: crypto.randomUUID(), at: parsed.data.receivedAt, status: request.status, detail: `Synthetic company response: ${classification}; unverified`, simulated: true });
    const job = this.makeJob("RESPONSE", [{ kind: "request", id }]);
    const analysis: ResponseItem = { requestId: id, classification, explanation: "Synthetic interpretation; not independently verified.", evidenceIds: [], job };
    return { analysis, request };
  }
  updatePreferences(input: unknown) { this.requireAuth(); const parsed = PreferencesPatch.safeParse(input); if (!parsed.success) throw new MockApiError("VALIDATION", 400); this.preferences = { ...this.preferences, ...parsed.data, updatedAt: now() }; return this.preferences; }
  dashboard() { this.requireAuth(); if (this.scenario === "empty") return { services: 0, recommendationsPending: 0, requestsOpen: 0, requestsCompanyConfirmed: 0 }; return { services: this.services.length, recommendationsPending: this.recommendations.filter(r => r.status === "PROPOSED").length, requestsOpen: this.requests.filter(r => r.status !== "COMPANY_CONFIRMED").length, requestsCompanyConfirmed: this.requests.filter(r => r.status === "COMPANY_CONFIRMED").length }; }
}
export const mockState = new MockState();
