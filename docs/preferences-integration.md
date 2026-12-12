# T2 production integration and verification

The authenticated page uses the shared verified-user helper. Production GET/PATCH at `/api/preferences` use the session-aware Supabase server client and return the existing envelopes. GET returns safe defaults without writing when the caller has no preference row. PATCH rejects unexpected fields, checks service visibility with the caller's session, and passes the partial patch to one RPC. The preferences page handles the shared production 401 response and still uses browser MSW in development mock mode.

The production `GET /api/services` adapter calls Lathikaa's unchanged `listServicesForCurrentUser()` and sorts its results by UUID before returning opaque cursor pages. The two upstream queries for services and evidence links are each subject to the project's PostgREST row cap. This can omit services or truncate their evidence links. `hasMore: false` means the adapter exhausted the returned subset. Coordinate database pagination with Lathikaa before relying on complete listings for larger accounts. The preferences write check uses bounded owner-scoped ID queries and the RPC checks ownership again.

The production page verifies identity directly because `/preferences` is outside the shared middleware matcher. The page check denies signed-out access. Confirm refresh across expired sessions in the live Auth test. Server Components cannot persist refreshed cookies through the shared client when no writable response is present. Coordinate matcher coverage with Lathikaa if that flow requires a middleware change.

## Migration review

The operator confirmed that production recorded the migrations in order: `20261212120000_create_evidence_and_services.sql`, `20261212120100_create_policy_analysis.sql`, then `20261212120200_create_privacy_preferences.sql`. The preferences migration depends on `auth.users` and the unique `services(user_id, id)` key. `protected_services` links to the caller's preferences row and to a same-owner service. RLS permits authenticated users to select their own rows, with direct writes and anonymous access revoked.

The RPC validates protected-service UUIDs against the same version and variant rules as the shared Zod `Id` contract, including the nil and max exceptions. The API canonicalizes letter case before deduplication. The RPC also deduplicates by PostgreSQL's UUID type and checks every selected service against the caller.

`read_my_privacy_preferences()` is a read-only invoker function that aggregates a complete snapshot. `patch_my_privacy_preferences(jsonb)` is a restricted definer function so normal authenticated sessions can write through one transaction while table writes remain unavailable. It uses an empty search path, schema-qualified relations, an explicit `auth.uid()` check, authenticated-only execution, and an allowlist of patch fields. The per-owner upsert serializes writes to that owner's preferences. Only present fields change, including replacement or clearing of protected services when that field is present. The same-owner foreign key also protects against service removal between validation and insertion. The transaction is designed to roll back on error. Post-write fault injection was skipped in live verification.

## Live verification results

The operator confirmed the deployed migration and catalog checks and the browser persistence results. The local harness log records the direct database checks using two dedicated ordinary Supabase Auth sessions and the publishable client.

| Check | Result | Observation |
|---|---|---|
| Migrations, RLS and RPC privileges | PASS | Three versions were applied and recorded. RLS was enabled on all nine application tables. The preferences RPC privileges matched the approved design. |
| Authenticated persistence | PASS | Saving, reloading and resetting worked, and the accounts' preferences remained independent. |
| Direct SELECT isolation | PASS | For each session, SELECT returned one own row and zero foreign rows for `user_preferences`, `protected_services` and `services` in the fixture checks. |
| Cross-user writes and service references | PASS | Foreign INSERTs, preference and link UPDATEs, and direct links to foreign services returned `42501`. Foreign service UPDATEs affected zero rows. Each user could protect their own service. |
| RPC identity and selections | PASS | Supplied `userId` and `user_id` fields and patches mixing a scalar edit with a foreign service ID returned `22023`. Both snapshots, including timestamps, stayed unchanged. Mixed-case duplicates reduced to one ID, and an empty array cleared the selection. |
| Concurrent PATCH | PASS | Concurrent patches to different fields preserved both changes. |
| Preference restoration | PASS | Both accounts' original editable preferences were restored. |
| Anonymous access | PASS | Direct SELECT on all three tables and calls to both preferences RPCs were denied with PostgreSQL `42501`. |
| Post-write fault injection | SKIPPED | No failure was injected after the RPC began writing on the shared project. |
| Synthetic service cleanup | SKIPPED | Both ordinary authenticated DELETEs returned `42501`. The two labeled synthetic services remain for separately authorized cleanup. |

T2 is complete for the verified MVP scenarios. Large-account service pagination remains incomplete because the database-layer row cap still applies. The live concurrency result covers disjoint scalar updates. Competing replacement sets and an injected post-write rollback remain outside the recorded results.

## Two-user RLS and transaction verification

Run these checks after separate approval and migration application to a designated test project. Use disposable users A and B with ordinary authenticated sessions and a publishable client. Keep sessions separate and do not use a service-role client.

1. Create a synthetic service for each account using that account's session. Record both service UUIDs. Signed out, confirm `/preferences` redirects and the three API operations return 401 on valid requests. Verify anonymous direct table reads and both RPCs are denied.
2. As A, read defaults and check neither table gained records. PATCH one boolean and protect A's service. Read back the response and verify unchanged fields, exactly one link, the authenticated user ID and a server timestamp. Repeat a duplicate selection and clear it with `[]`. Restore A's selection for the next checks.
3. As B, query both tables directly with `user_id = A` and expect no rows. Verify B's GET returns only B's preferences, and `GET /api/services` lists only B's services. Repeat with A and B reversed. Verify direct INSERT, UPDATE and DELETE are denied even for the caller's own preferences and links.
4. As A, PATCH a boolean together with B's service ID and expect a sanitized validation error. Repeat directly with the authenticated `patch_my_privacy_preferences` RPC to bypass only the application's precheck. Re-read A's preferences and verify the boolean, timestamp, and links remain identical. Check that server-owned fields, mixed-case duplicate IDs, and selection clearing behave as expected through the direct RPC.
5. With two independent sessions for A, concurrently send patches changing different scalar fields and check both persist. Then submit two competing protected-service replacements and verify the final selection is one complete set. During an approved migration test, verify a failing link insert rolls back the scalar update and link removals rather than leaving a partial write.

Record results for both users without storing credentials, session tokens or raw harness output in Git. Offline application tests use mocked Supabase responses to verify the single-RPC boundary.
