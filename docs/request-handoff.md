# T6 Manual Privacy Request Handoff

T6 is **IN PROGRESS**. The prepared request editor shows the immutable service and action, warns about unsaved edits, and copies plain text on demand. Users find and review the company's official privacy channel independently. The app accepts no destination and opens no external page or composer. Local cleanup and permission review display personal-note guidance. The synthetic flow records preparation only and labels all events as simulated.

## Execution contract and safeguards

- `POST /api/requests/:id/execute` preserves the frozen `ExecuteInput` and `PrivacyRequest` shapes. It accepts `USER_HANDOFF` with the proposed strong `If-Match` precondition containing the saved draft version, such as `"1"`. `SUPPORTED_EXTERNAL` returns 422. Destination, ownership, status and action fields are rejected.
- The user explicitly confirms that the saved wording matches the approved service and action. The writer verifies the owner, checks that the request is prepared and its recommendation is still approved, and locks the parent request before checking the saved version. It rechecks current essential and protected-service restrictions. Only `ACCESS` can pass those restrictions for a protected or essential service.
- A true record logs preparation for manual handoff. It returns `PREPARED` with null submission and confirmation timestamps. The receipt uses one owner-scoped row per draft revision and one use of each key per request. Replaying the same key for the current revision returns the existing receipt. A stale revision, a second key for the same revision, or reuse of a key for another revision returns 409. Reloading performs no write. Reconfirmation of the same revision retries with the same key.

## Local verification

Typecheck, lint, 160 Vitest tests, the production build, Git whitespace checks and three Edge journeys passed. The handoff journey exercised explicit approval, draft save, copy, confirmation, a lost response and idempotent retry after reload. Seven disposable PostgreSQL scenarios verified default writer denial, owner and approval checks, protection changes, unsent receipts, concurrent draft edits and handoff retries, and rollback.

## Hosted activation

`20261212121200_create_privacy_request_handoffs.sql` is an additive draft after T4 `20261212121000` and T5 `20261212121100`. It also depends on T2 preferences and service protections. Slot `21200` was unused in the fetched refs. The receipt stores the draft version, key and timestamp without duplicating the draft text or adding a destination. Authenticated owners can read their receipts. The migration leaves `record_my_request_handoff(uuid, integer, text)` ungranted and the application defaults to disabled recording via `AFTERYOU_ENABLE_REQUEST_HANDOFF`.

Jointly review the version precondition, migration order and activation grant. After separately approved prerequisite deployment, use two ordinary Auth accounts in isolated hosted verification to exercise write grants, owner isolation, protection changes, concurrent saves and handoffs, lost responses and unsent state after reload. Production activation waits for hosted authorization and persistence. The app's copying and recording have no external delivery integration.
