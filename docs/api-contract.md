# API contract v0 (joint approval pending)

All timestamps are ISO 8601 with offset; identifiers are UUIDs. Success is `{data, error:null, meta:{requestId,simulated}}`; failure is `{data:null,error:{code,message,requestId?,retryAfterSeconds?},meta}`. Lists return `{items,page:{cursor,limit,hasMore}}`, with `limit` 1–100 (default 20). Cursor is opaque in live mode; the mock uses a numeric cursor. Except health and development-only mock sign-in, all endpoints require a valid Supabase Auth bearer token in live mode. The backend derives ownership from the token, never a client supplied user ID. Mock auth is synthetic and development only. Mock mode uses a synthetic session held by the browser mock worker, without contacting Supabase.

| Method | Path | Request | Response `data` | Success | Notes |
|---|---|---|---|---|---|
| GET | `/api/health` | none | `{status:"ok"}` | 200 | Public |
| POST | `/api/mock/auth/sign-in` | `{identity:"synthetic-user"}` | `Session` | 200 | Development/test only; synthetic identity |
| GET | `/api/mock/auth/session` | none | `Session` | 200 | Development/test only; 401 if signed out |
| POST | `/api/mock/auth/sign-out` | none | `{signedOut:true}` | 200 | Development/test only |
| POST | `/api/mock/scenario` | `{scenario:"normal"|"empty"|"rate-limit"|"ai-failure"|"job-failure"}` | same object | 200 | Development/test only; signed-in synthetic user |
| GET | `/api/dashboard` | none | `Dashboard` | 200 | Auth |
| POST | `/api/discovery/import` | `ImportInput` | `{evidence:Evidence[],job:Job}` | 202 | No external AI by default |
| POST | `/api/discovery/analyse` | `{evidenceIds:UUID[]}` | `{job:Job}` | 202 | Poll status |
| GET | `/api/services` | cursor, limit | `Service[]` page | 200 | Auth |
| GET | `/api/services/:id` | none | `Service` | 200 | Owned resource |
| POST | `/api/policies/analyse` | `{serviceId,policyUrl?}` | `{job:Job}` | 202 | URL allowlist and SSRF checks |
| GET | `/api/policies/:serviceId` | none | `PolicyAnalysis` | 200 | Fetch completed analysis by owned service |
| GET | `/api/recommendations` | cursor, limit | `Recommendation[]` page | 200 | Auth |
| POST | `/api/recommendations/generate` | `{serviceIds:UUID[]}` | `{job:Job}` | 202 | Auth |
| POST | `/api/recommendations/:id/approve` | `DecisionInput` | `DecisionResult` | 200 | Returns prepared request ID; repeat returns existing decision |
| POST | `/api/recommendations/:id/reject` | `DecisionInput` | `DecisionResult` | 200 | `requestId:null`; opposing decision is 409 |
| GET | `/api/requests` | cursor, limit | `PrivacyRequest[]` page | 200 | Auth |
| GET | `/api/requests/:id` | none | `PrivacyRequest` | 200 | Auth |
| POST | `/api/requests/:id/execute` | `{idempotencyKey:string,channel:"USER_HANDOFF"|"SUPPORTED_EXTERNAL"}` | `PrivacyRequest` | 200/202 | Only approved, prepared requests; handoff stays PREPARED |
| POST | `/api/requests/:id/responses` | `ResponseInput` | `{analysis:ResponseAnalysis,request:PrivacyRequest}` | 202 | Company statements remain DECLARED |
| GET | `/api/preferences` | none | `Preferences` | 200 | Auth |
| PATCH | `/api/preferences` | partial preference fields | `Preferences` | 200 | Auth |
| GET | `/api/jobs/:id` | none | `Job` | 200 | Poll owned job; 404 if absent |

Long tasks return `Job` with `QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`, integer progress 0–100, `resultRefs` (kind and UUID), normalized `error`, and creation/update timestamps. Clients poll `GET /api/jobs/:id` until terminal status, starting at roughly one second and backing off with jitter; obey `Retry-After` on 429. Do not infer success from an HTTP 202. The mock advances `QUEUED` → `RUNNING` → `SUCCEEDED` on successive polls. Production job infrastructure is jointly owned; each feature owner submits and processes their own job types. A policy result ref uses the service ID; read `/api/policies/:serviceId` after success. Typical failures: 400 validation, 401 unauthenticated, 403 unowned, 404 absent, 409 invalid transition, 429 rate limit, 503 AI unavailable, 500 internal. Never reveal raw provider errors. A browser visit, email or policy statement does not prove current retention. `COMPANY_CONFIRMED` records a company claim, not independently verified deletion.

## Joint review changes from initial draft

Added development-only synthetic auth and scenario endpoints, `GET /api/jobs/:id`, and `GET /api/policies/:serviceId`. Jobs now include `resultRefs`. Repeated approval returns the same prepared request ID; repeated execution with the same idempotency key returns the same request. User handoff remains `PREPARED`. Mock responses are always marked `simulated:true`. These changes require both developers' approval before freezing the contract.
