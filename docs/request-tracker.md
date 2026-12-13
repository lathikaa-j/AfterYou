# T8 Privacy Request Tracker

T8 is **IN PROGRESS**. The tracker at `/requests` lists approved actions, recorded activity and submission provenance. It supports status filters and paged results. The existing request detail displays the complete recorded timeline and latest response provenance. `COMPANY_CONFIRMED` means a company claim from a user-imported response. User-reported submissions and company claims remain unverified.

## Read interfaces

Draft migration `20261212121400_create_request_tracker_reads.sql` follows `21000` through `21300`. It factors the existing T7 lifecycle rules into an internal projection. For each owned, approved request the latest response is selected by `received_at DESC, recorded_at DESC, id DESC`. Without a response the projection uses `SUBMITTED` only when a declaration exists and otherwise uses `PREPARED`. The prepared row supplies immutable approval data. Timeline events use the recorded timestamps, with preparation first on a timestamp tie, then event ID ordering.

| Public read RPC | Result |
| --- | --- |
| `read_my_request_counts()` | JSONB `{owner, requestsOpen, requestsCompanyConfirmed}` using one database aggregate and snapshot |
| `read_my_requests(p_limit integer, p_after_prepared_at timestamptz, p_after_id uuid, p_status text)` | JSONB `{owner, items: PrivacyRequest[]}`, with up to `p_limit + 1` items for cursor detection |
| `read_my_request_monitoring(p_id uuid)` | The existing T7 detail projection with the complete request timeline, submission and latest response summary |

The RPCs use `auth.uid()`, fixed search paths and authenticated-only EXECUTE. The internal helpers `project_my_request_lifecycle(p_id uuid)` and `project_my_request_item(p_id uuid, p_current_status text)` have no application-role EXECUTE. The list selects a bounded page of lifecycle metadata before formatting timelines. Direct access to private T7 tables remains revoked. The count selects only lifecycle metadata. The page and frozen detail response expose request fields and timeline metadata. The separate T7 monitoring endpoint continues to expose safe response excerpts to the owner.

`GET /api/requests` keeps the frozen list envelope. It accepts limit 1–100, an opaque cursor, and an optional status filter. Cursors bind the filter to the immutable `(prepared_at, id)` key, retaining the full timestamp precision. Pagination is stable for unchanged results. A request can enter or leave a status filter between page reads as its lifecycle changes. `GET /api/requests/:id` keeps the frozen detail envelope and returns the same 404 for foreign and absent IDs. Missing storage or malformed records return 503. The tracker resolves service names via the existing owned Services API and shows the service ID if the name is unavailable.

## L7 dashboard integration

Use `readOwnedRequestCounts(client, verifiedUser.id)` from `@/lib/server/requests/tracker` inside Lathikaa's existing server aggregation. The adapter makes a single RPC call and validates the owner and both counts. Replace the two filters on `privacy_requests.status` with these results and preserve the existing Dashboard response. Exact aggregate counts are independent of the PostgREST row cap. `requestsOpen` includes every status except `COMPANY_CONFIRMED`, including `FAILED`, pending joint approval. Missing storage raises an unavailable error. The app has no additional dashboard endpoint.

Before hosted verification, confirm the migration slot and deploy approved `21000`–`21400` in dependency order under separate authorization. Ordinary authenticated read access comes from the reviewed migration. Keep the writer grants and flags disabled until their separate hosted verification. Confirm both counts, filtering, timeline ordering, pagination and cross-owner isolation with two ordinary accounts.

## Local verification

Typecheck, lint, 179 Vitest tests, the production build, Git whitespace checks and four focused Edge journeys passed. Nine disposable PostgreSQL scenarios verified T7 regression behavior, read privileges, zero and one request, transitions and timeline order, and exact counts and cursor traversal across 1,005 requests including tied timestamps.
