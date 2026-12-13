# T7 Request Monitoring

T7 is **IN PROGRESS**. The prepared request page can record “I submitted this request myself” with the user's reported time. Copying, handoff confirmation and elapsed time leave the request prepared. The report is displayed as **USER-REPORTED / UNVERIFIED**. Personal review notes for local cleanup or permission review cannot be reported as company submissions.

The response form accepts manually pasted plain text and a reported received time. It previews the exact text and a provisional assessment before a separate save confirmation. The response remains **USER-DECLARED**. The analysis runs locally and on the application database without Groq or external retrieval. It produces short excerpts only from recognized statements and offers follow-up for review. More complex, mixed, quoted, negated and unrecognized responses remain ambiguous. Explicit whole-message claims may map to `COMPANY_CONFIRMED` only for the matching erasure or account-closure action. This status records a company claim, and `confirmedAt` remains null.

| Assessment | Frozen request status | Frozen response classification |
| --- | --- | --- |
| Acknowledgement | ACKNOWLEDGED | ACKNOWLEDGEMENT |
| Request for information | UNRESOLVED | UNRESOLVED |
| Partial resolution | PARTIAL | PARTIAL |
| Company-claimed completion | COMPANY_CONFIRMED | COMPANY_CONFIRMED |
| Rejection | FAILED | UNRESOLVED |
| Ambiguous or follow-up needed | UNRESOLVED | UNRESOLVED |

## Proposed API and persistence

- `GET /api/requests/:id/monitoring` returns the owner-scoped `{request, submission, latestResponse}` projection in the standard envelope. `POST` on the same path accepts `{confirmed:true, submittedAt}` and returns that projection. Times use ISO 8601 with an offset. The claimed submission must fall between preparation and the present. A matching retry returns the original declaration, and a conflicting time returns 409. The two monitoring endpoints are proposed additive interfaces for joint review.
- `POST /api/requests/:id/responses` keeps the frozen `ResponseInput` and `ResponseResult` shapes and HTTP 202. Analysis is computed inline with `job:null` and `evidenceIds:[]`. Recorded response text stays in owner-scoped storage and is omitted from the response and timeline. The claimed received time must be between the reported submission and the present. Identical text after line-ending and outer-whitespace normalization with the same claimed time replays. The same text with a different claimed time conflicts. Current status uses the latest claimed receipt time, then recording time and ID.
- Draft migration `20261212121300_create_privacy_request_monitoring.sql` depends on T4 `21000`, T5 `21100`, and T6 `21200`. It adds private submission and company response records, timestamps and a read projection with append-only event IDs. The original T4 row remains the prepared approval snapshot. T7 derives the lifecycle from the new records and guards T5 draft and T6 handoff mutations after submission. The existing request listing and full tracker are outside this slice.
- Tables use RLS with direct application-role access revoked. The read RPC returns only the verified owner's projection. Both writers take the same parent lock as T5/T6 and derive ownership from `auth.uid()`. Status projection, receipt insertion and timeline visibility commit together. The T7 migration leaves `declare_my_request_submission(uuid, boolean, timestamptz)` and `import_my_request_response(uuid, timestamptz, text)` ungranted. The server write feature flag `AFTERYOU_ENABLE_REQUEST_MONITORING` defaults to off.

## Local verification

Typecheck, lint, 173 Vitest tests, the production build, Git whitespace checks, and four focused Edge journeys passed. The monitoring journey covered handoff staying prepared, an explicit submission report, acknowledgement, ambiguous pasted markup rendered as plain text, and reload. Six disposable PostgreSQL scenarios covered default writer denial, owner isolation, concurrent declaration and import replay, direct denial of raw text, older responses leaving the latest status intact, and rollback.

## Hosted acceptance

Confirm the migration slot in hosted history and jointly review the additive endpoints, private text retention and logging, and the two writer grants. Deploy approved T4–T7 migrations in dependency order under separate authorization. Before enabling production writes, verify the grant boundaries, owner isolation, provenance, concurrency, retry, rollback and persistence with two ordinary accounts in an isolated hosted environment.

## L7 dashboard and T8 coordination

L7's current dashboard aggregation filters `privacy_requests.status`. That field is the immutable T4 preparation state. `read_my_request_monitoring(p_id uuid)` derives current status for one owned request. It selects the latest response by received time, then recorded time and ID, and falls back to the submission declaration or preparation state.

The smallest dashboard change is an owner-scoped SQL aggregate returning both counts from that same status projection in one snapshot. For parity with the frozen mock, `requestsOpen` counts projected statuses other than `COMPANY_CONFIRMED`, including `PREPARED` and `FAILED`. Confirm that definition jointly if a failed request should be terminal. `requestsCompanyConfirmed` counts requests whose current projected status is `COMPANY_CONFIRMED`. The aggregate needs only IDs, outcome and ordering metadata. Keep original response bodies and excerpts out of the dashboard query.

T8 can use the existing monitoring read for a known request ID and timeline. There is no production request list or dashboard-count RPC in T7. For the frozen paged request list, add a bounded owner-scoped read over the same status projection and compose timelines for the page through the existing detail projection. A shared private status query can support both additions. The frozen Dashboard and PrivacyRequest shapes can carry the projected values. The read interfaces need only authenticated EXECUTE grants after migration review. Keep raw response table grants revoked.
