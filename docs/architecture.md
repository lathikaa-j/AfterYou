# Architecture and implementation status

Status key: **VERIFIED** means inspected in this repository; **IMPLEMENTED** means executable code exists; **MOCK ONLY** means synthetic behavior exists in MSW but no live counterpart; **PLANNED** means documented design without implementation; **TBD** requires a focused joint decision. The shared foundation and five-component architecture are team-approved. T1 is implemented locally on `feature/thulasi` after baseline `2cf3eac`; feature-specific agents and live integration remain planned.

## Verified stack and paths

| Area | Version or location | Status |
|---|---|---|
| Framework | Next.js 15.5.29 App Router, React 19.1.1, TypeScript 5.9.2 | VERIFIED |
| Styling and UI tooling | Tailwind CSS 4.1.12, `components.json` shadcn/ui configuration, Lucide 0.468.0 | VERIFIED; feature design PLANNED |
| Contracts and mocks | Zod 4.6.7; MSW 2.10.5 | IMPLEMENTED foundation |
| AI and data SDKs | Groq SDK 0.37.0; Supabase JS 2.57.0 and SSR 0.6.1 | Dependencies VERIFIED; live adapters PLANNED |
| Graph, motion and charts | `@xyflow/react` 12.9.2, Motion 12.23.12, Recharts 2.15.4 | Dependencies VERIFIED; feature use PLANNED |
| Tests | Vitest 4.1.12, Playwright 1.66.0 | IMPLEMENTED foundation tests |

`src/app/page.tsx` is a placeholder landing page, `src/app/layout.tsx` is the root layout and mock gate, and `src/app/mock-smoke/page.tsx` exercises a synthetic browser session. There are no production `src/app/api/**` routes or feature route groups yet. Feature UI, routes, server modules and agents follow [feature ownership](feature-ownership.md) when built. `src/lib/client/api.ts` implements `contractRequest`; `src/lib/contracts/index.ts` defines Zod data types, envelopes and route registry. The shared foundation is approved; changes to public shapes in [API contract](api-contract.md) require joint review.

`fixtures/synthetic.ts` supplies sample services and recommendations. `src/mocks/browser.ts`, `state.ts` and `handlers.ts` implement the combined browser MSW API and synthetic state, with sign-in, discovery, policy, recommendation, approval, request, response and job simulations. `src/components/mock-gate.tsx` starts the worker before dependent content. These are **MOCK ONLY** for the product journey. `src/lib/ai/provider.ts` implements the unchanged `AiProvider` interface and schema-checked `MockAiProvider`. `src/lib/server/ai/config.ts` validates the server key and model selection. `src/lib/server/ai/groq/` now implements `GroqAiProvider`, strict Zod-to-JSON-Schema validation, a Next server-only import guard and a lazy shared factory, **IMPLEMENTED locally**. The adapter is not a feature agent or a live integrated journey; see [AI provider](ai-provider.md).

`src/lib/server/supabase/config.ts` validates environment configuration on demand. A shared Supabase Free project in Sydney (`ap-southeast-2`) is **team-reported configured**, including email authentication, signup and required email confirmation; Lathikaa's project access and local environment setup are also team-reported. This does not establish production Auth flows, PostgreSQL tables, migrations or RLS: those are **PLANNED**. The existing `NEXT_PUBLIC_SUPABASE_ANON_KEY` name holds the publishable key; do not rename it or expose privileged credentials. Lathikaa owns browser/server clients and Auth utilities. Thulasi administers the project and alone applies approved remote migrations. Separate authenticated application test users are required for two-user isolation verification; dashboard access is not an application session. [Database schema](database-schema.md) is a proposed design, not a deployed schema. Shared job infrastructure and production workers are **PLANNED**; MSW's queued/running/succeeded poll behavior is **MOCK ONLY**. Response-evidence writing, audit event format/implementation owner, shared job interface and dashboard query interface are **TBD** through focused joint coordination.

## Privacy preferences (T2)

`/preferences` uses the existing preferences GET/PATCH and paginated services contracts through `contractRequest`. The page sends changed fields only and treats the validated PATCH response as the saved state. The existing synthetic session and MSW worker support the demo. The App Router route group adds no shell or authentication layout.

`/preferences` verifies production callers in the page because the middleware matcher covers `/app/:path*`. Production preferences GET/PATCH use the shared [authentication helpers](authentication.md), the session-aware Supabase client and the existing owner-scoped validation service. The services GET adapter pages the shared owner-scoped listing in memory. The deployed T2 migration defines select-only RLS access and a restricted atomic write RPC. Authenticated persistence and direct two-user RLS passed for the MVP. See [T2 integration and verification](preferences-integration.md) for the observed results and remaining limits.

## Shared agent jobs

L6-A adds a guarded Policy Intelligence execution path with a shared `POLICY` job, existing Groq provider, exact browser-host association, 24-hour maximum job reuse, and an unversioned atomic SQL/citation draft. Production policy readiness remains false. See [Policy Intelligence Agent](policy-intelligence-agent.md).

`GET /api/jobs/:id` reads an owned persisted job with the shared Supabase session. The server-only lifecycle repository and draft migration are implemented locally. L3 import and L4 Discovery still need jointly reviewed atomic writers and live verification. See [shared agent jobs](agent-jobs.md).

## Privacy Decision Agent (T3)

The local Decision Agent produces evidence-backed drafts through a deterministic path or an explicit-consent provider path. The authenticated recommendations page and read API use the existing contracts. A dedicated T3 transaction binds job inputs to owned services and commits recommendations, citations and shared job completion together. Production generation remains disabled pending hosted verification. See the [T3 handoff](decision-agent.md).

## Approved five-component workflow (production implementation PLANNED)

1. **Discovery Agent — Lathikaa:** analyze authorized evidence, deduplicate service relationships, classify evidence and retain uncertainty in structured results.
2. **Policy Intelligence Agent — Lathikaa:** safely retrieve supported public policies, extract attributable practices and grounded request channels, and persist findings. URL, DNS/IP and redirect checks are required before retrieval.
3. **Privacy Decision Agent — Thulasi:** use discovery, evidence, policy findings and preferences to generate grounded recommendations; validate every reference and apply deterministic safety and consequence rules. `GUEST` is the shared contract value for guest browsing; the full relationship enum is `ACCOUNT`, `GUEST`, `OAUTH`, `SUBSCRIPTION`, `UNKNOWN`.
4. **Human-supervised execution workflow — Thulasi:** present review and explicit approval/rejection, draft accurate requests, offer supported execution or transparent handoff, and record idempotent events. AI may draft; deterministic backend code enforces approval, owner, destination and state.
5. **Monitoring Agent — Thulasi:** import and analyze company responses, preserve excerpts and uncertainty, update real request events and suggest follow-up. Existing contract status values are `PREPARED`, `SUBMITTED`, `ACKNOWLEDGED`, `PARTIAL`, `COMPANY_CONFIRMED`, `FAILED`, `UNRESOLVED`; richer interpretations must map to these without inventing a new public status.

Central TypeScript orchestration is the approved approach; no distributed infrastructure is required. T1 provides one server-side Groq adapter to both slices behind `AiProvider`, preserving `MockAiProvider`. Callers import `getGroqAiProvider` from `@/lib/server/ai/groq` and pass the existing `AiRequest<T>` with a compatible Zod object schema. `GROQ_REASONING_MODEL` defaults to `openai/gpt-oss-120b`; `GROQ_FAST_MODEL` defaults to `openai/gpt-oss-20b`. The proposed split is 20B for simpler classification/extraction and 120B for complex policy, discovery and decision reasoning, pending evaluation. The adapter uses strict structured output, final Zod validation, bounded retries/timeouts and an in-process concurrency limit of two; this is not a distributed account-wide quota. Configuration, transport, schema handling and feature prompts remain separate. No browser key, per-agent Groq client, paid OpenAI API or fabricated production fallback. See [AI provider](ai-provider.md).

## Intended data flow and boundaries

Authorized import → validated evidence with provenance → service relationship/discovery → attributed policy finding → preference-aware recommendation → human approval/rejection → prepared request → supported execution or user handoff → recorded company response and request timeline. Each live API step must derive owner from Auth, validate input/output, enforce RLS and same-owner references, and keep consequential execution in deterministic server code. External evidence, policies and responses are untrusted; AI output is advisory. See [security](security.md) and [rules](RULES.md).

T4 adds explicit review and decision confirmation on Recommendations. A draft owner-scoped transaction records the decision and atomically preserves the approved action in a prepared request row. Hosted decision actions are disabled pending migration and verification. See [Human Approval Centre](human-approval.md).

T5 reads that snapshot and stores editable draft text separately. Draft saves use an expected version and leave the approved request in PREPARED status. The proposed draft API and write activation are pending joint review and hosted verification. See [Privacy Request Preparation](request-drafts.md).

T6 adds manual copying and explicit confirmation of the saved draft revision. Its proposed owner-scoped write records preparation for handoff and keeps the request in PREPARED status. Hosted activation is pending. See [Manual Privacy Request Handoff](request-handoff.md).

T7 derives request status from a distinct user-reported submission and manually imported response records. Owners review the unverified provenance and deterministic analysis on the request page. Hosted writing and verification are pending. See [Request Monitoring](request-monitoring.md).

T8 shares the owner-scoped lifecycle projection between the request tracker, T7 detail and both dashboard counts. The tracker uses bounded cursor pagination and shows recorded activity. Hosted read verification and the L7 dashboard handoff are pending. See [Request Tracker](request-tracker.md).

Environment variable **names only**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GROQ_API_KEY`, `GROQ_REASONING_MODEL`, `GROQ_FAST_MODEL`, `NEXT_PUBLIC_USE_MOCK_API`. Use `.env.example`; keep each `.env.local` private. For local work: Node 20.20.2, `npm ci`, `npm run dev:mock`, then `/mock-smoke`. Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; Playwright uses `npm run test:e2e` when browser setup is available. Vercel production runtime is intended to be Node 24.x; see [deployment](deployment.md). Dependency advisories: [dependency security](dependency-security.md).

Both slices use one Supabase database and one Groq API key, with separate user-scoped test data and shared quota. The current mock and contracts are shared integration surfaces; each developer owns UI and backend work for their own slice. See [feature ownership](feature-ownership.md) for exact paths and endpoints.
# L7 dashboard integration checkpoint

The protected `/app` page aggregates owner-scoped service, evidence, existing policy analysis and recommendation records on the server. The frozen `/api/dashboard` response requires request counts; until request storage is integrated, retrieval fails closed with a normalized unavailable response. See [dashboard](dashboard.md).
