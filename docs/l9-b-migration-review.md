# L9-B joint migration review

Review the ordered 20700–21400 suffix below. The three atomic drafts were scaffolded with the local Supabase `migration new` workflow, assigned the reserved versions, and populated from the accepted Git blobs. The migration directory contains one file per version from 20000 through 21400.

| File under `supabase/migrations` | Git blob SHA |
| --- | --- |
| `20261212120700_atomic_evidence_import.sql` | `7e300c807d61d6716e38478ef41d12eccc70716a` |
| `20261212120800_atomic_discovery_persistence.sql` | `c158b71a9499151a434a76447121c93b404e065f` |
| `20261212120900_atomic_policy_analysis.sql` | `69124ec8cc2fce7aa49a85e66ce5da670f725b69` |
| `20261212121000_create_recommendation_approvals.sql` | `41d4c6e2dacd3f5883bf0e000bfe7b01566fc953` |
| `20261212121100_create_privacy_request_drafts.sql` | `4fb2da3d8884850dcda729b9d01bc78a7bcc9af8` |
| `20261212121200_create_privacy_request_handoffs.sql` | `0bbf155c64a893bcdffa8d835c7728b72f1f571b` |
| `20261212121300_create_privacy_request_monitoring.sql` | `0137a4f367240360c58d031a69fcf654684249d7` |
| `20261212121400_create_request_tracker_reads.sql` | `dc05a04c9c16c0eaf2e44c6752cff89120b5a910` |

## Permissions

- 20700–20900 grant authenticated EXECUTE on the signed `complete_my_evidence_import(text,text)`, `mutate_my_discovery_job(text,text)` and `mutate_my_policy_job(text,text)` RPCs. These require the authenticated owner and a valid command signature. Direct authenticated INSERT is revoked on evidence imports/items, services/service evidence, and policy analyses/findings/finding evidence. 20800 also revokes direct UPDATE of the previously granted service columns. 20900 grants owner-scoped read access to policy passages and citation links.
- 21000–21400 leave `decide_my_recommendation`, `save_my_request_draft`, `record_my_request_handoff`, `declare_my_request_submission` and `import_my_request_response` ungranted to application roles. Authenticated users have owner-scoped draft, monitoring, request list and count reads. `requestsOpen` includes every eligible lifecycle status except `COMPANY_CONFIRMED`, a company claim.

## Evidence and hosted preflight

Disposable acceptance used the exact drafts from `67709367477a23a288554aa785a704ef8a408c2b`. The three corrected verification scripts exited 0 under `psql -X -v ON_ERROR_STOP=1` at `17d71ef0efe8d06b21bfddd5923e479006e77e0e`. Separate earlier tests passed competing import retries, Discovery and Policy claims/completions, rollback, and owner isolation. The local corrected 21000–21400 sequence compiled and verification covered approval RPC denial and owner-scoped counts. Reuse this evidence for the identical blobs.

The hosted preflight supplied for this review reports 20000–20600 present, 20700–21400 absent, zero service-name collision groups, and the writer key unprovisioned. These values are operator-supplied and were not re-queried in this packaging task.

## Before an authorized rollout

1. Verify project identity and recheck the ordered migration history with a read-only query of `supabase_migrations.schema_migrations`. Confirm 20700–21400 are the exact pending suffix. Check prerequisite tables, extensions, and function definitions. Count collisions by grouping `public.services` on `(user_id, lower(name))` and counting groups with more than one row. Verify only writer-key presence through an authorized operator session.
2. Confirm the target backup and recovery procedure, jointly approve the manifest, and preview the migration plan using the linked project's supported CLI dry run. Thulasi applies the reviewed suffix only in the separately authorized execution window.
3. After application, review migration history, RLS and the effective role privileges. Use two ordinary authenticated accounts to verify owner-scoped reads, foreign-owner denial, direct-write revocations, pagination, and exact lifecycle counts. Keep signed workflow tests separate and require approval for any writer provisioning or activation. Keep request writer grants and all production gates disabled pending separate verification.
4. Stop at the first failed migration or verification. Preserve migration history and capture the failing version and error. Agree on a forward repair or use the reviewed recovery procedure. Avoid blanket resets, history repairs, or reversal of committed migrations.

Release coordination still needs an advisory disposition for the pinned dependencies, a Node 24 deployment and smoke-test plan, and joint approval of hosted migration and writer rollout. Synthetic review runs locally via `npm run dev:mock`.
