import { z } from "zod";

export const Id = z.string().uuid();
export const Timestamp = z.string().datetime({ offset: true });
export const EvidenceClass = z.enum(["OBSERVED", "DECLARED", "INFERRED", "UNKNOWN"]);
export const Relationship = z.enum(["ACCOUNT", "GUEST", "OAUTH", "SUBSCRIPTION", "UNKNOWN"]);
export const PrivacyAction = z.enum(["ACCESS", "WITHDRAW_CONSENT", "REVOKE_PERMISSION", "OPT_OUT", "ERASURE", "DELETE_ACCOUNT", "LOCAL_CLEANUP", "NONE"]);
export const RequestStatus = z.enum(["PREPARED", "SUBMITTED", "ACKNOWLEDGED", "PARTIAL", "COMPANY_CONFIRMED", "FAILED", "UNRESOLVED"]);
export const JobStatus = z.enum(["QUEUED", "RUNNING", "SUCCEEDED", "FAILED"]);
export const ErrorCode = z.enum(["VALIDATION", "UNAUTHORISED", "FORBIDDEN", "NOT_FOUND", "CONFLICT", "RATE_LIMITED", "AI_UNAVAILABLE", "INTERNAL"]);
export const ApiError = z.object({ code: ErrorCode, message: z.string(), requestId: z.string().optional(), retryAfterSeconds: z.number().int().positive().optional() });
export const envelope = <T extends z.ZodTypeAny>(data: T) => z.object({ data, error: z.null(), meta: z.object({ requestId: z.string(), simulated: z.boolean().default(false) }) });
export const errorEnvelope = z.object({ data: z.null(), error: ApiError, meta: z.object({ requestId: z.string(), simulated: z.boolean().default(false) }) });
export const Page = z.object({ cursor: z.string().nullable(), limit: z.number().int().min(1).max(100).default(20), hasMore: z.boolean() });
export const Session = z.object({ userId: Id, email: z.string().email(), expiresAt: Timestamp });
export const Evidence = z.object({ id: Id, sourceType: z.enum(["EMAIL", "BROWSER", "OAUTH", "MANUAL", "POLICY", "COMPANY_RESPONSE"]), sourceLabel: z.string(), observedAt: Timestamp, capturedAt: Timestamp, excerpt: z.string(), synthetic: z.boolean() });
export const ImportInput = z.object({ sourceType: z.enum(["EMAIL", "BROWSER", "OAUTH", "MANUAL"]), items: z.array(z.object({ sourceLabel: z.string().min(1), observedAt: Timestamp, excerpt: z.string().max(20000) })).min(1).max(100) });
export const Job = z.object({ id: Id, type: z.enum(["DISCOVERY", "POLICY", "RECOMMENDATIONS", "RESPONSE"]), status: JobStatus, progress: z.number().int().min(0).max(100), resultRefs: z.array(z.object({ kind: z.enum(["service", "policy", "recommendation", "request", "response"]), id: Id })), error: ApiError.nullable(), createdAt: Timestamp, updatedAt: Timestamp });
export const Service = z.object({ id: Id, name: z.string(), relationship: Relationship, lastObservedAt: Timestamp.nullable(), evidenceIds: z.array(Id), isEssential: z.boolean(), summary: z.string() });
export const Finding = z.object({ id: Id, serviceId: Id, claim: z.string(), classification: EvidenceClass, evidenceIds: z.array(Id), source: z.string(), explanation: z.string(), limitations: z.string(), observedAt: Timestamp.nullable(), analysedAt: Timestamp });
export const PolicyAnalysis = z.object({ serviceId: Id, policyUrl: z.string().url().nullable(), analysedAt: Timestamp, findings: z.array(Finding) });
export const Recommendation = z.object({ id: Id, serviceId: Id, action: PrivacyAction, rationale: z.string(), evidenceIds: z.array(Id), status: z.enum(["PROPOSED", "APPROVED", "REJECTED"]), createdAt: Timestamp, decidedAt: Timestamp.nullable() });
export const DecisionInput = z.object({ reason: z.string().max(2000).optional() });
export const DecisionResult = z.object({ recommendation: Recommendation, requestId: Id.nullable() });
export const TimelineEvent = z.object({ id: Id, at: Timestamp, status: RequestStatus, detail: z.string(), simulated: z.boolean() });
export const PrivacyRequest = z.object({ id: Id, recommendationId: Id, serviceId: Id, action: PrivacyAction, status: RequestStatus, preparedAt: Timestamp, submittedAt: Timestamp.nullable(), confirmedAt: Timestamp.nullable(), timeline: z.array(TimelineEvent), idempotencyKey: z.string().nullable() });
export const ResponseInput = z.object({ receivedAt: Timestamp, body: z.string().min(1).max(50000) });
export const ResponseAnalysis = z.object({ requestId: Id, classification: z.enum(["ACKNOWLEDGEMENT", "PARTIAL", "COMPANY_CONFIRMED", "UNRESOLVED"]), explanation: z.string(), evidenceIds: z.array(Id), job: Job.nullable() });
export const Preferences = z.object({ userId: Id, allowExternalAi: z.boolean(), redactBeforeAi: z.boolean(), notifyOnResponse: z.boolean(), protectedServiceIds: z.array(Id), updatedAt: Timestamp });
export const Dashboard = z.object({ services: z.number().int().nonnegative(), recommendationsPending: z.number().int().nonnegative(), requestsOpen: z.number().int().nonnegative(), requestsCompanyConfirmed: z.number().int().nonnegative() });
export const AuditEvent = z.object({ id: Id, actorId: Id, action: z.string(), resourceId: Id.nullable(), at: Timestamp, detail: z.string() });
export const Health = z.object({ status: z.literal("ok") });
export const AuthInput = z.object({ identity: z.literal("synthetic-user") });
export const MockScenarioInput = z.object({ scenario: z.enum(["normal", "empty", "rate-limit", "ai-failure", "job-failure"]) });
export const DiscoveryInput = z.object({ evidenceIds: z.array(Id).min(1) });
export const PolicyInput = z.object({ serviceId: Id, policyUrl: z.string().url().optional() });
export const GenerateInput = z.object({ serviceIds: z.array(Id).min(1) });
export const ExecuteInput = z.object({ idempotencyKey: z.string().min(8).max(128), channel: z.enum(["USER_HANDOFF", "SUPPORTED_EXTERNAL"]) });
export const PreferencesPatch = Preferences.pick({ allowExternalAi: true, redactBeforeAi: true, notifyOnResponse: true, protectedServiceIds: true }).partial().refine(v => Object.keys(v).length > 0);
export const ImportResult = z.object({ evidence: z.array(Evidence), job: Job });
export const JobResult = z.object({ job: Job });
export const ResponseResult = z.object({ analysis: ResponseAnalysis, request: PrivacyRequest });
export const paged = <T extends z.ZodTypeAny>(item: T) => z.object({ items: z.array(item), page: Page });
export const routes = {
  health: { method: "GET", path: "/api/health", response: envelope(Health) },
  signIn: { method: "POST", path: "/api/mock/auth/sign-in", request: AuthInput, response: envelope(Session) },
  session: { method: "GET", path: "/api/mock/auth/session", response: envelope(Session) },
  signOut: { method: "POST", path: "/api/mock/auth/sign-out", response: envelope(z.object({ signedOut: z.literal(true) })) },
  mockScenario: { method: "POST", path: "/api/mock/scenario", request: MockScenarioInput, response: envelope(MockScenarioInput) },
  dashboard: { method: "GET", path: "/api/dashboard", response: envelope(Dashboard) },
  import: { method: "POST", path: "/api/discovery/import", request: ImportInput, response: envelope(ImportResult) },
  discovery: { method: "POST", path: "/api/discovery/analyse", request: DiscoveryInput, response: envelope(JobResult) },
  services: { method: "GET", path: "/api/services", response: envelope(paged(Service)) },
  service: { method: "GET", path: "/api/services/:id", response: envelope(Service) },
  policy: { method: "POST", path: "/api/policies/analyse", request: PolicyInput, response: envelope(JobResult) },
  policyResult: { method: "GET", path: "/api/policies/:serviceId", response: envelope(PolicyAnalysis) },
  recommendations: { method: "GET", path: "/api/recommendations", response: envelope(paged(Recommendation)) },
  generate: { method: "POST", path: "/api/recommendations/generate", request: GenerateInput, response: envelope(JobResult) },
  approve: { method: "POST", path: "/api/recommendations/:id/approve", request: DecisionInput, response: envelope(DecisionResult) },
  reject: { method: "POST", path: "/api/recommendations/:id/reject", request: DecisionInput, response: envelope(DecisionResult) },
  requests: { method: "GET", path: "/api/requests", response: envelope(paged(PrivacyRequest)) },
  request: { method: "GET", path: "/api/requests/:id", response: envelope(PrivacyRequest) },
  execute: { method: "POST", path: "/api/requests/:id/execute", request: ExecuteInput, response: envelope(PrivacyRequest) },
  response: { method: "POST", path: "/api/requests/:id/responses", request: ResponseInput, response: envelope(ResponseResult) },
  preferences: { method: "GET", path: "/api/preferences", response: envelope(Preferences) },
  updatePreferences: { method: "PATCH", path: "/api/preferences", request: PreferencesPatch, response: envelope(Preferences) },
  job: { method: "GET", path: "/api/jobs/:id", response: envelope(Job) },
} as const;
export type Service = z.infer<typeof Service>;
export type Recommendation = z.infer<typeof Recommendation>;
export type PrivacyRequest = z.infer<typeof PrivacyRequest>;
export type Job = z.infer<typeof Job>;
export type Evidence = z.infer<typeof Evidence>;
export type Finding = z.infer<typeof Finding>;
export type PolicyAnalysis = z.infer<typeof PolicyAnalysis>;
export type Preferences = z.infer<typeof Preferences>;
export type ResponseAnalysis = z.infer<typeof ResponseAnalysis>;
export type Session = z.infer<typeof Session>;
