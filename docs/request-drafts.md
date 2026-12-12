# T5 Privacy Request Preparation

T5 is **IN PROGRESS**. A confirmed synthetic approval links to `/requests/[id]`, where the user reviews the approved service, action, rationale and evidence references. The editor starts with a deterministic template, supports editing and saving, and copies plain text on explicit request. The request stays **PREPARED / NOT SENT**.

Templates use only the approved action. The editor shows the service name and evidence separately, so draft text never automatically copies evidence, identifiers, names from imported sources, or destinations. Permission review and local cleanup start as personal notes. Templates distinguish past evidence from current account status or provider retention. User-authored text is plain text and cannot change the structured approved action or set a destination. Any later delivery flow must separately verify the destination and review whether edited text still reflects the approval.

## Proposed additive interface

The shared route registry and the frozen `GET /api/requests/:id` response remain unchanged. The proposed draft interface uses the standard success and error envelopes with private, non-cacheable responses.

| Endpoint | Input | Success |
| --- | --- | --- |
| `GET /api/requests/:id/draft` | Request ID | `{ approval, draft: null \| { subject, body, version } }` |
| `PATCH /api/requests/:id/draft` | `{ subject, body, expectedVersion }` | Same envelope and data shape with a saved draft |

The approval contains `requestId`, `serviceId`, `serviceName`, `action`, `rationale`, `evidenceIds`, `preparedAt` and `status: "PREPARED"`. Only the draft text and expected version are writable. The subject is limited to 160 characters and the body to 6,000. Use expected version zero for the first save. Identical text is a no-op even after a lost response. A stale version with different text returns 409. The editor retains the local text and lets the user review the latest saved version before choosing which text to use.

## Persistence and activation

- The draft `20261212121100_create_privacy_request_drafts.sql` depends on `20261212121000_create_recommendation_approvals.sql`. The version was unused in the checkout and fetched Git refs. Recheck hosted migration history before application.
- `privacy_request_drafts` stores one draft per prepared request using a same-owner composite foreign key. The owner-scoped read uses RLS and requires a prepared request and an approved recommendation. The writer rechecks the same state under row locks and updates only the draft table. The T4 approval snapshot remains immutable.
- The draft migration grants authenticated readers access and leaves `save_my_request_draft(uuid, integer, text, text)` ungranted. The API also defaults to disabled writes unless `AFTERYOU_ENABLE_REQUEST_DRAFT_WRITES` is explicitly enabled. A separately approved rollout must grant execute on that function to `authenticated` before live writes can work. Keep direct table writes and anonymous and service-role RPC access revoked.

## Local verification

Typecheck, lint, 155 Vitest tests, the production build, Git whitespace checks, and three focused Edge browser journeys passed. The draft browser journey covers approval, retry after an interrupted save, reload, plain-text copy, and review of a stale-version conflict. Six disposable PostgreSQL scenarios passed, including default write denial, cross-owner and direct-write rejection, validation rollback, immutable approval, concurrent saves on independent connections, and loss of draft access when approval is absent.

## Hosted acceptance

Jointly review the additive API, migration and writer grant. In isolated hosted verification use two ordinary Auth accounts to verify eligibility, cross-owner denials, grant boundaries, retry, concurrent edits and persistence after reload. Verify T4 hosted approval before exercising the full live journey. Keep T5 in progress and production writes disabled until those checks pass.
