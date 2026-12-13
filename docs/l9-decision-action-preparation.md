# L9 Decision and Action activation preparation

Base: `24df3f91784b19b1fd7d76844208685ad106033f`. Lathikaa owns the hosted rollout. This pass covers recommendation generation through monitoring. It does not establish current hosted schema or activation state.

| Capability | Production boundary and persistence | Activation dependency |
| --- | --- | --- |
| Generate recommendations | `POST /api/recommendations/generate` verifies the session, same-site JSON, and a stable UUID idempotency key. Migration 20600 binds the signed command to the owner and service selection and writes proposals, citations and terminal job state in one transaction. External AI is optional and separately consented. | `AFTERYOU_ENABLE_RECOMMENDATION_GENERATION`, prerequisites through 20600, matched server and database signing configuration, hosted two-user/consent checks. The existing signed RPC grant needs no additional EXECUTE grant. Agree on recovery for interrupted RUNNING claims. |
| Approve or reject | The authenticated decision endpoint calls `decide_my_recommendation` (21000). It locks an owned proposal, checks current protections and records the decision. Approval atomically creates an immutable PREPARED snapshot. | `AFTERYOU_ENABLE_RECOMMENDATION_DECISIONS` and separate RPC permission review. |
| Save request draft | `PATCH /api/requests/:id/draft` calls `save_my_request_draft` (21100). The owned approved request is locked and version checks protect against overwritten edits. | `AFTERYOU_ENABLE_REQUEST_DRAFT_WRITES` and separate RPC permission review. |
| Record handoff | `POST /api/requests/:id/execute` supports only USER_HANDOFF. `record_my_request_handoff` (21200) checks the reviewed revision and protections. Its receipt remains PREPARED with no submission timestamp. | `AFTERYOU_ENABLE_REQUEST_HANDOFF` and separate RPC permission review. |
| Report submission and monitor | The declaration and response endpoints use separate RPCs (21300). Submission must be explicitly user-reported. Company text is user-declared, the outcome is bounded to recognized statements, and company completion remains an unverified claim. | `AFTERYOU_ENABLE_REQUEST_MONITORING` and separate review of both grants and response-data retention. |

Read-only request detail, list and dashboard counts use the owner-scoped lifecycle projection in 21400. `requestsOpen` includes all projected statuses except `COMPANY_CONFIRMED`, including FAILED. No contract, migration or count semantics changed.

The [comment-only permission draft](../supabase/drafts/l9_decision_action_permissions.sql) lists the five exact authenticated EXECUTE candidates and corresponding revocations. Current migrations leave all five disabled. A grant would let ordinary authenticated callers invoke the owner-scoped RPC directly, independently of the Next.js feature flag. Joint review must explicitly accept that boundary or require server-bound authorization before any grant. Table writes, private-schema privileges, and anon or service-role grants are not part of the proposal.

The HTTP changes reject non-JSON and cross-site recommendation-generation requests before dispatch and align response assessment with PostgreSQL's ASCII case folding. Unicode lookalikes stay ambiguous in both layers, so a successfully persisted ambiguous reply does not surface as a failed import due to classifier disagreement.

Before approval, Lathikaa should confirm the hosted prerequisite history and backup/recovery, effective grants, two-user owner isolation, conflict/retry behavior, and the complete lifecycle with ordinary Auth sessions. Review concurrent first-time service protection and interrupted recommendation-job recovery. Production status remains pending.


## Local persistence check

A fresh loopback PostgreSQL cluster compiled all 15 repository migrations. Two synthetic Auth identities exercised the owner checks. The five request writers were denied before temporary grants in that database and denied again after revocation while owner reads remained available. A preseeded proposal exercised approval replay, conflicting decisions, draft revision checks, unsent handoff, explicit submission, post-submission edit denial, foreign-owner denial, conservative Unicode response classification, older-response replay, company-claim counts and private-body denial. The recommendation writer key table remained empty. Actual signed generation and an external AI call were outside this check; the recommendation tests use fake transport and exercise the consent and job orchestration paths.
