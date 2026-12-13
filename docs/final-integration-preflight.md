# Final integration preflight

## A. Code integration

The local preflight combines Lathikaa's dashboard checkpoint `2df20c0` and Thulasi's tracker checkpoint `7c9119b2` from the fetched `origin/develop` base. The shared task ledger preserves both implementation histories and their hosted gates.

L7 uses `readOwnedRequestCounts(client, verifiedUser.id)` from `@/lib/server/requests/tracker`. A single call to `read_my_request_counts()` supplies both values in the frozen Dashboard response. Counts follow T8's latest-response ordering. `requestsOpen` includes every current status except `COMPANY_CONFIRMED`, including `FAILED`, pending joint approval. A company-confirmed outcome is a company claim imported by the user. Missing or invalid count storage yields HTTP 503 from the dashboard API. The production dashboard page can show its available metrics alongside a request-count unavailable message.

## B. Migration files and grants

The project history supplied for the preflight records `20261212120000` through `20261212120600` as applied. The integrated migration directory contains these versions and the request chain `20261212121000` through `20261212121400`, in approval, draft, handoff, monitoring and tracker order.

| Reserved version missing from migrations | Existing draft |
| --- | --- |
| `20261212120700` | `supabase/drafts/atomic_evidence_import.sql` |
| `20261212120800` | `supabase/drafts/atomic_discovery_persistence.sql` |
| `20261212120900` | `supabase/drafts/atomic_policy_analysis.sql` |

Finalize the three atomic migrations jointly. The tracker reads require the request migration chain, including authenticated EXECUTE on the T8 count and list RPCs and the T7 monitoring read RPC. Approval and subsequent writes have separate gates. Draft save, handoff, manual submission and response import writers still require separate approved EXECUTE grants and flags. Recommendation generation also depends on server-only writer configuration and hosted transaction checks.

## C. Hosted verification

Use two ordinary authenticated accounts after joint migration approval to confirm dashboard counts, foreign-owner isolation, tracker pagination, response ordering and absence of private response bodies from dashboard and list responses. Verify absent or inaccessible storage remains unavailable. Verify atomic writes, retries and rollback before each production capability is activated. Check deployed migration history and effective grants against the reviewed SQL.

## D. Deployment and demo

Verify a Node 24.x Vercel build and authenticated smoke test with production feature flags disabled. Run the synthetic walkthrough separately with `npm run dev:mock` and its visible simulation labels. The walkthrough distinguishes handoff preparation from user-reported submission and company claims from independently verified outcomes.

## Local verification

Typecheck, lint, the production build, 231 Vitest tests, four focused contract tests, eight Edge journeys and nine disposable PostgreSQL scenarios passed. The disposable database verified ordinary-user isolation, rollback, response ordering, and exact counts and cursor traversal across 1,005 requests. The complete Edge journey followed imported synthetic evidence through Discovery, recommendation, approval, saved draft, handoff, reported submission, acknowledgement, tracker and dashboard. It observed no off-origin browser requests.
