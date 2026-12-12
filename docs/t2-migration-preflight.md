# T2 Supabase migration preflight

This is the historical pre-application review from local baseline `a55fde0` on `feature/thulasi`. At that stage, the offline suite passed 106 tests and the preflight made no hosted database queries. The operator subsequently applied and verified the three migrations. See [T2 live verification results](preferences-integration.md#live-verification-results).

## Migration order and static review

| Order | Migration | Dependency and review result |
|---|---|---|
| 1 | [20261212120000_create_evidence_and_services.sql](../supabase/migrations/20261212120000_create_evidence_and_services.sql) | Requires `auth.users` and `gen_random_uuid()`. Creates evidence and service tables, indexes, and same-owner keys. RLS is owner-scoped. Authenticated users have SELECT/INSERT, with UPDATE limited to listed `services` columns. |
| 2 | [20261212120100_create_policy_analysis.sql](../supabase/migrations/20261212120100_create_policy_analysis.sql) | References services and evidence from step 1. Findings use a three-column FK to bind the analysis and service to the same owner. Authenticated users have owner-scoped SELECT/INSERT. |
| 3 | [20261212120200_create_privacy_preferences.sql](../supabase/migrations/20261212120200_create_privacy_preferences.sql) | Requires the unique `services(user_id,id)` key from step 1. Adds two tables, owner-only SELECT policies and two RPCs. The write RPC is the only application write path. |

Static review found no evident PostgreSQL syntax or dependency errors, top-level destructive DDL or DML, unrelated changes, seed inserts, or edits to existing tables. The drafts add tables, constraints, indexes, RLS and grants. Foreign-key cascades affect future parent deletions. The T2 RPC contains an owner-scoped DELETE of obsolete protection links, which runs only when the caller explicitly replaces their selection. The first two drafts revoke application and anonymous grants as written, but do not explicitly revoke Supabase's `service_role` grants. Inspect and reconcile the target's effective privileges against the approved design. T2 explicitly revokes `service_role` on both tables and functions. No test uses a service-role session.

## Read-only remote preflight

At preflight time, this checkout had no Supabase connector, CLI executable, linked project files, or discoverable management/database session. Standard operator credential variables and the CLI token cache were checked for presence only. Remote conflicts, applied versions and schema drift were unknown at that point.

1. Confirm the exact project reference and environment with the operator through the Supabase dashboard or an existing approved connection. Use an approved read-only database connection, the Management API's [read-only query endpoint](https://supabase.com/docs/reference/api/v1-read-only-query), or the target's SQL Editor with the script's read-only transaction. Do not copy credentials or full privately reviewed catalog output into chat, Git, or the results log. When the query interface returns only the last result, run each SELECT separately inside its own `BEGIN READ ONLY` and `COMMIT` block. For APIs or CLI commands that already enforce read-only mode and accept only SELECT statements, submit the SELECTs individually without the transaction markers.
2. Run [the read-only catalog inventory](../supabase/verification/t2_migration_preflight.sql). Verify the server prerequisites, all nine relation names and their types, index names, columns, constraints, RLS flags, policies, effective grants, unexpected triggers, and both RPC names and overloads. A permission error or missing visibility does not establish absence. If the inventory finds existing definitions, compare them privately with the approved SQL.
3. If the inventory resolves `supabase_migrations.schema_migrations`, run the query below in a read-only transaction. Otherwise record that the history table was absent and still compare the actual schema. With an already linked and verified CLI project, `supabase migration list --remote` (CLI v3) or `supabase migration list --linked` (v2) is an alternative. These commands compare versions, so use the catalog checks for definition drift.

```sql
begin read only;
select m.version, to_jsonb(m) ->> 'name' as migration_name
from supabase_migrations.schema_migrations as m
order by m.version;
commit;
```

| Read-only check | Expected before an initial application | Actual |
|---|---|---|
| Target and prerequisites | Verified intended project, `auth.users`, `auth.uid()` and UUID generator exist | Not checked remotely |
| Migration versions | Each version classified as pending or already applied and equivalent. An absent history table alone proves nothing about existing objects. | Unknown |
| Relations, constraints, indexes, policies, function overloads and grants | Pending objects absent. Any already-applied prefix exactly matches its approved migrations. No untracked collisions or privilege drift. | Unknown |

Stop for review if an applied version lacks matching objects, objects exist without matching migration history, a predecessor is missing, unexpected remote-only versions affect the plan, privileges differ, or the planned target is ambiguous. Do not repair migration history or skip DDL to clear a conflict.

## T2 RPC review

The reader is `SECURITY INVOKER` and filters by `auth.uid()`, then aggregates protected IDs in a single query. The writer is `SECURITY DEFINER` so callers can write through the RPC while both tables remain read-only to the application role. It takes only a JSON patch, derives identity from `auth.uid()`, rejects a missing caller and unknown fields, fixes `search_path` to empty, and schema-qualifies application objects. Execute is revoked from PUBLIC, anon, authenticated and service_role before granting it solely to authenticated. Review inherited privileges, actual ownership, unexpected overloads, and callable exposure on the target before approval.

The writer validates and deduplicates UUIDs and checks ownership before writing. The FK independently enforces same-owner links if the set changes concurrently. The upsert locks the per-owner preference row through the transaction, preserves omitted booleans, and replaces protection links only if supplied. An empty array clears links, while omission leaves them intact. A database error rolls back the whole RPC. A lost or invalid HTTP response can follow a committed RPC, so confirm the saved state with GET before assuming a failed save rolled back. The response uses the shared shape, with UUIDs, booleans, a UUID array and server timestamp. PostgreSQL compilation, response serialization, locking, rollback and effective RLS still need verification.

## Live verification procedure for later authorization

Use a designated test project and ordinary publishable-key sessions for dedicated disposable User A and User B. Use separate browser profiles and isolated Supabase client instances. Authenticate each account normally. Keep credentials, tokens, and private outputs out of logs. Run the app in real API mode and confirm successful envelopes show `meta.simulated: false`. Use fresh synthetic services, at least A1/A2 and B1/B2. Keep a separate publishable-key client with no session for anonymous checks.

For application calls, use each profile's same-origin browser session with `fetch('/api/preferences')`, `fetch('/api/services')` and JSON PATCH requests. For direct Data API checks, use each ordinary session's `client.from(...)` or `client.rpc(...)`; never use an admin SQL session to simulate either caller. Use the authenticated client to record HTTP status or PostgreSQL error code where available. Compare the PATCH response to the subsequent GET with the existing Preferences contract, allowing protected IDs to be sorted by the database. Capture actual results beside the expected result.

| Check | Procedure and expected result | Actual |
|---|---|---|
| Grants and ownership | Rerun catalog inventory. T2 tables have RLS and SELECT-only authenticated privileges, with no anon or direct service-role access. Confirm actual RPC signature, trusted owner, fixed search path, expected invoker/definer modes, and no PUBLIC/anon/service-role execute. Neither app role can inherit ownership or bypass RLS. Compare evidence/policy grants and constraints against their migrations. | Pending |
| Anonymous access | With a fresh browser, `/preferences` redirects to login. Valid GET/PATCH preferences and GET services requests return 401. With the unsigned publishable client both direct T2 table reads and both RPC calls are denied. | Pending |
| Defaults (A and B) | For each fresh user, GET returns false/true/true and an empty array for that user's ID. Read both tables with that user's ordinary client to confirm GET did not create a row. | Pending |
| PATCH and persistence | As each user, PATCH one different boolean plus an owned service. Check returned ID, timestamp and values, then GET and compare all persisted fields. Log out, log back into the same account in a fresh session, and verify the same saved result. | Pending |
| Cross-user reads and updates | With B's session, select both T2 tables filtered by A's ID. Expect zero rows. Attempt direct UPDATE of A's preferences and protected links. Expect permission denied under the T2 SELECT-only grants. Repeat in reverse. Also attempt own-row direct INSERT/UPDATE/DELETE and expect denial. | Pending |
| Cross-user service references | As A, request B1 plus a changed boolean through both the API and the authenticated write RPC. Expect rejection in both and unchanged values, protected links and timestamp afterward. Repeat as B targeting A1. Services GET for each account must show only owned fixtures. | Pending |
| Input and selection handling | For each caller, try an invalid UUID, malformed UUID variant, an empty patch, and a payload with `userId` or `updatedAt`. Expect rejection through the API and direct RPC. Send mixed-case duplicates of an owned UUID and expect one link. Omit `protectedServiceIds` and expect the links to remain. Send `[]` and expect no links. | Pending |
| Concurrency | Use two separate sessions for the same user and start two PATCH requests together, each changing a different boolean. Expect both values to persist in the final GET. Repeat with two different complete protection selections. Expect one whole set, with no partially combined set. | Pending |
| Post-write failure rollback | In the designated disposable environment only, seed a protected service to retain as the baseline and a second currently unprotected owned service. Under a separately approved operator transaction, delete the unprotected fixture and hold the transaction open. From the ordinary owner's session, start the write RPC with a scalar change and a selection replacing the baseline with the unprotected fixture. If PostgreSQL confirms the RPC is waiting on the FK lock after its ownership check, commit the fixture deletion. Expect the RPC to reject and the original scalar values, links and timestamp to match an independent GET. If the intended interleaving cannot be confirmed, mark this check inconclusive. Do not run this setup on real data. | Pending |
| Session expiry | Check normal refresh with an expired access token and a still-valid refresh session. Then use an invalid or expired session with no usable refresh token. Expect page redirect and API 401s, with a rejected PATCH leaving preferences unchanged. Use dedicated sessions only and coordinate `/preferences` middleware coverage if refresh does not persist. | Pending |

Record target, verified migration versions, test date, role used, pass/fail and a sanitized observation. Keep offline mocks separate from live evidence.

## Planned execution and recovery

After separate authorization and joint review of the exact SQL, rehearse against a disposable Supabase-compatible database with the same prerequisites, then complete the two-user checks there. Make the reviewed migration files reproducible from an approved Git revision before any hosted application. Confirm backup or point-in-time recovery availability and who can restore. Keep T2 IN PROGRESS until live checks pass.

Thulasi should use one verified target, one operator session, and the supported CLI version. Re-run the read-only checks immediately beforehand. In the separately authorized execution window, preview from the checkout linked to that target with `supabase db push --dry-run --remote --skip-vault` (v3) or `supabase db push --dry-run --linked` (v2). Cancel if anything beyond the reviewed pending suffix appears. After explicit authorization to apply, run the matching command without `--dry-run`, checking the target shown by the CLI. Keep the default prompts, omit `--include-roles`, `--include-seed`, and `--include-all`, and confirm the plan contains migrations only. Re-read history and the catalog after application, then run the approved verification before enabling use. See the [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-config#supabase-db-push).

If any step fails, stop. Check both the actual objects and history before retrying. Do not assume the whole three-file batch rolled back. The T2 draft wraps its statements in a transaction, but runner bookkeeping and previous successful versions need separate verification. Preserve data, stop exposing the feature if necessary, and prefer a reviewed forward correction. Use an approved restore only if forward recovery is unsuitable and the restore's impact is understood. Avoid blanket drops, cascade cleanup, or migration-history repair without separate review.
