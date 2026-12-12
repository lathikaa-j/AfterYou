# Proposed shared Supabase schema — design only

No migration has been created or applied by this document. Both developers must approve names, constraints, RLS policies and migration order before implementation. Use one Supabase project and database, with separate developer test users. UUIDs map to contract `Id`, `timestamptz` to contract `Timestamp`, and nullable columns to contract nullable fields. Store enum-like contract values as constrained `text` columns so either feature can extend them only after contract review. `auth.users(id)` is the identity source; use `auth.uid()` for ownership, never a client-supplied `user_id`.

Every user-owned table below has `user_id uuid not null references auth.users(id)`, a `(user_id, id)` unique key where `id` exists, an index beginning with `user_id`, and RLS enabled. Child-to-parent references use composite `(user_id, parent_id)` foreign keys so a row cannot point to another user's resource. Do not expose a service-role/secret key to the browser. Server code must perform the same ownership checks before consequential actions even when RLS is enabled.

## Tables and ownership

| Table | Owner | Key columns and constraints | Contract mapping |
|---|---|---|---|
| `profiles` | Lathikaa, auth infrastructure | `user_id` PK/FK to `auth.users`, `created_at`, `updated_at`; no credentials or raw auth tokens | Session comes from Auth, not this table |
| `evidence_imports` | Lathikaa | `id`, `user_id`, `source_type` (`EMAIL`, `BROWSER`, `OAUTH`, `MANUAL`), `status`, `created_at`; optional private storage object path | `ImportInput` batch provenance |
| `evidence_items` | Lathikaa | `id`, `user_id`, `import_id` nullable, `source_type`, `source_label`, `observed_at`, `captured_at`, `excerpt`, `synthetic` default false; import FK same owner | `Evidence` |
| `services` | Lathikaa | `id`, `user_id`, `name`, `relationship` contract enum, `last_observed_at` nullable, `is_essential`, `summary`, `created_at`, `updated_at`; no global uniqueness on name | `Service` |
| `service_evidence` | Lathikaa | `(user_id, service_id, evidence_id)` PK; composite FKs to both parents | `Service.evidenceIds` |
| `policy_analyses` | Lathikaa | `id`, `user_id`, `service_id`, `policy_url` nullable, `analysed_at`, `status`; index `(user_id, service_id, analysed_at desc)`; one current result selected by latest successful timestamp | `PolicyAnalysis` |
| `privacy_findings` | Lathikaa | `id`, `user_id`, `policy_analysis_id`, `service_id`, `claim`, `classification`, `source`, `explanation`, `limitations`, `observed_at` nullable, `analysed_at`; same-owner FKs | `Finding` |
| `finding_evidence` | Lathikaa | `(user_id, finding_id, evidence_id)` PK and same-owner FKs | `Finding.evidenceIds` |
| `user_preferences` | Thulasi Ram | `user_id` PK/FK, `allow_external_ai` default false, `redact_before_ai` default true, `notify_on_response` default true, `updated_at` | `Preferences` |
| `protected_services` | Thulasi Ram | `(user_id, service_id)` PK; same-owner FK to `services` | `Preferences.protectedServiceIds` |
| `recommendations` | Thulasi Ram | `id`, `user_id`, `service_id`, `action`, `rationale`, `status` (`PROPOSED`, `APPROVED`, `REJECTED`), `created_at`, `decided_at` nullable, `decision_reason` nullable; same-owner FK to services | `Recommendation` |
| `recommendation_evidence` | Thulasi Ram | `(user_id, recommendation_id, evidence_id)` PK; same-owner FKs | `Recommendation.evidenceIds` |
| `privacy_requests` | Thulasi Ram | `id`, `user_id`, `recommendation_id` unique per user, `service_id`, `action`, `status` contract enum, `prepared_at`, `submitted_at` nullable, `confirmed_at` nullable; same-owner FKs | `PrivacyRequest` |
| `execution_attempts` | Thulasi Ram | `id`, `user_id`, `request_id`, `idempotency_key`, `channel`, `status`, `created_at`, `completed_at` nullable, `external_reference` nullable; unique `(user_id, request_id, idempotency_key)` | Internal execution ledger; `PrivacyRequest.idempotencyKey` is the accepted key |
| `request_events` | Thulasi Ram | `id`, `user_id`, `request_id`, `at`, `status`, `detail`, `simulated` default false; append-only | `TimelineEvent` |
| `company_responses` | Thulasi Ram | `id`, `user_id`, `request_id`, `received_at`, private content reference or redacted body, `classification`, `explanation`, `created_at`; same-owner FK | `ResponseInput`, `ResponseAnalysis` |
| `response_evidence` | Thulasi Ram | `(user_id, response_id, evidence_id)` PK; same-owner FKs | `ResponseAnalysis.evidenceIds` |
| `agent_jobs` | Joint | `id`, `user_id`, `type` (`DISCOVERY`, `POLICY`, `RECOMMENDATIONS`, `RESPONSE`), `status` (`QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`), `progress` integer 0–100, `result_refs` JSONB array validated by server, `error_code`, `error_message` sanitized, `created_at`, `updated_at`; index `(user_id, status, created_at)` | `Job` and `GET /api/jobs/:id` |
| `audit_events` | Joint | `id`, `user_id`, `actor_id`, `action`, `resource_id` nullable, `at`, `detail` redacted; append-only and no user update/delete | `AuditEvent` |

`profiles` and `user_preferences` use `user_id` as their sole primary key; other tables use `id` UUID. The composite owner keys are additional constraints. Raw imported email, policy downloads and company response bodies should use private Supabase Storage only when necessary, with a storage path scoped by `user_id` and matching object policies; store minimal redacted excerpts in public-schema rows. No real personal data belongs in synthetic fixtures.

## Cross-feature relationships and invariants

- `recommendations.service_id` and `protected_services.service_id` reference Lathikaa's `services`; `recommendation_evidence.evidence_id` and `response_evidence.evidence_id` reference Lathikaa's `evidence_items`. These require the shared service/evidence key and ownership rules first. Thulasi Ram may develop against synthetic IDs and local seed data while those migrations are pending.
- `Evidence.sourceType` already includes `COMPANY_RESPONSE`, while public `ImportInput` does not. Thulasi Ram's Monitoring workflow may create response evidence through a jointly agreed internal evidence repository owned by Lathikaa. Do not broaden the public import contract or write into evidence tables through an unreviewed shortcut.
- `privacy_requests.recommendation_id` is unique, so one approved recommendation maps to one prepared request. Approval plus request creation and audit event must occur atomically in one database transaction or carefully controlled server function. Rejecting a recommendation creates no request. `NONE` cannot be approved for execution.
- `privacy_requests.service_id` must equal its recommendation's service; enforce in server transaction or a database constraint/trigger after review. The request's `action` snapshots the approved recommendation action.
- Execution requires the same user's approved recommendation and prepared request. `execution_attempts` prevents duplicate external sends. `USER_HANDOFF` leaves the request `PREPARED`; only confirmed external submission sets `SUBMITTED`. A company claim can set `COMPANY_CONFIRMED`, which does not mean independently verified deletion.
- Policy and discovery jobs belong to Lathikaa; recommendation and response jobs belong to Thulasi Ram. Both write through the jointly defined `agent_jobs` interface. Job result refs must point only to resources owned by the same user. The policy result ref currently uses `service_id` as documented in the existing API contract.
- Dashboard counts read Lathikaa's services plus Thulasi Ram's recommendations and requests. Agree on a read-only query or view and status filters before implementing the live dashboard. Do not duplicate counts in a mutable dashboard table.

## RLS and test users

For each user-owned table, enable RLS before exposing it through the Data API. Authenticated users may select their own rows with `using ((select auth.uid()) = user_id)`; permitted inserts require `with check ((select auth.uid()) = user_id)`; permitted updates require both `using` and `with check`. Do not grant anonymous access. Restrict mutations on `agent_jobs`, `audit_events`, `execution_attempts`, approval fields and external submission fields to validated server workflows. RLS policies and grants must be reviewed per table; a generic user update policy is insufficient for those records. Composite FKs prevent linking same-user child records to another user's parent. Private Storage objects need equivalent owner-scoped policies.

Use two separate, non-personal development Auth accounts in the same project, one for Lathikaa and one for Thulasi Ram. Store their credentials only in local `.env.local` or an approved secret store, never fixtures, code, docs or chat. Each developer creates test records under their own `auth.uid()`. Add cross-user RLS tests showing each account cannot read or mutate the other's services, findings, recommendations, requests, jobs or storage objects. Synthetic mock auth remains separate from these real test users and never accesses Supabase.

Supabase documentation: [RLS and `auth.uid()`](https://supabase.com/docs/guides/database/postgres/row-level-security), [service-role bypass](https://supabase.com/docs/guides/database/postgres/roles), [local migrations](https://supabase.com/docs/guides/local-development/database-migrations).

## Migration coordination and execution

Both developers jointly approve the initial shared migration for ownership conventions, common job/audit tables, cross-feature keys and RLS templates. Each developer then authors feature migrations using ordered filenames such as `<timestamp>_lathikaa_services.sql` or `<timestamp>_thulasi_requests.sql`; migration authorship follows the table map above. A migration that changes another owner's table, a shared table, an FK interface or a common enum needs both developers' review.

Develop and test migrations locally or against isolated local Supabase stacks; do not change the shared remote project directly in Studio. Once a feature branch is reviewed and merged into `develop`, one designated migration operator verifies the remote migration history, applies the ordered, reviewed set to the shared project, then records the applied versions in the integration PR. Never run two remote migration pushes concurrently. Promote additive parent tables before dependent child tables, then constraints/indexes and policies. Use a new forward migration to correct an already applied migration; do not edit or delete deployed migrations. Back up and rehearse destructive changes before deployment. No remote migration is authorized by this design document.
# L6-A policy migration handoff (unapproved)

`supabase/drafts/atomic_policy_analysis.sql` is an unversioned additive draft. It adds policy retrieval metadata, owner-scoped durable passages and finding-passage links, and `mutate_my_policy_job` using the existing private HMAC writer key and shared `agent_jobs`. It also revokes direct authenticated policy inserts so the atomic RPC is the sole writer. Joint review must confirm compatibility with existing policy and Decision Agent readers. `supabase/verification/verify_atomic_policy_analysis.sql` is prepared for an isolated PostgreSQL runtime but has not run. The proposed 20261212120900 reservation is not approved; do not move this draft into executable migrations or apply it without joint approval.
