# T4 Human Approval Centre

T4 is **IN PROGRESS**. The Recommendations page displays the service, action, rationale, evidence references and uncertainty. The synthetic journey requires a selection and a separate confirmation before posting a decision. Its approved requests stay in the existing mock state.

## Production decision boundary

- The unchanged `DecisionInput` and `DecisionResult` contracts serve both `POST /api/recommendations/:id/approve` and `POST /api/recommendations/:id/reject`. The routes use verified Supabase Auth, reject spoofed fields and bound JSON input. They return 503 by default and when the RPC is unavailable. `AFTERYOU_ENABLE_RECOMMENDATION_DECISIONS` gates the application UI and routes. Leave it unset until hosted verification. T3's generation flag is independent.
- `20261212121000_create_recommendation_approvals.sql` follows Lathikaa's reserved slots `20261212120700` for atomic evidence import, `20261212120800` for Discovery, and `20261212120900` for Policy. T4 depends on the services, preferences and recommendations schemas. The hosted operator reported that `20261212120000` through `20261212120600` are recorded. Recheck hosted history, schema drift and the chosen slot at joint review.
- `decide_my_recommendation(p_id, p_decision, p_reason)` derives the owner from `auth.uid()`. It locks the owned recommendation and accepts a transition only from `PROPOSED`. A repeated decision keeps the original timestamp, reason and request ID. A conflicting decision returns 409. Missing and foreign records both return 404.
- Approval records the decision and a single `PREPARED` request row atomically. The row uses a same-owner recommendation/service key and freezes the service ID and name, action, rationale, citation IDs and approval time. Rejection records the decision with no request row. These records store the T4 decision history. The shared audit interface remains pending.
- Owners can read their own request rows and call the narrow decision RPC after the migration is deployed. Direct table writes and execution by anonymous or service-role callers are denied. The application flag does not control direct authenticated RPC access, so apply the migration first in an isolated verification environment. No writer key is used by T4.
- `NONE` cannot be approved. Protected and essential services can receive approval only for `ACCESS`. T5 owns request content and destination review. A materially different action requires a fresh approved recommendation. T6 must check the immutable approval, the current constraints and any later destination approval before offering execution.

## Local verification

The draft compiled after all seven prerequisite migrations in disposable PostgreSQL. Tests verified grants and cross-owner isolation, immutable approval and stable replay, protected-service and rejection behavior, forced rollback, and concurrent same-action and opposing decisions on independent connections.

Typecheck, lint, 149 Vitest tests, a clean production build and Git whitespace checks passed. Two focused Edge browser tests passed, covering the synthetic generation and review flow, confirmation and cancellation, protected service controls, and rejection without a prepared request.

## Hosted acceptance

Review the draft jointly, then apply it under separate authorization. With two ordinary test accounts and clearly synthetic fixtures, verify missing and foreign rows, direct grants, protected-service handling, same-action replay, opposing decisions, rollback and parallel calls. Exercise both HTTP endpoints and reload the page to confirm decisions persist. Keep T4 in progress until these checks pass. A live end-to-end journey from newly generated recommendations also depends on separate T3 hosted generation verification.
