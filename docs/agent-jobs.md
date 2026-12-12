# Shared agent jobs handoff

The shared repository and `GET /api/jobs/:id` are implemented in the combined checkout. Joint migration review, hosted Supabase verification and both downstream workflows remain pending. L3 import and L4 analysis still return 503 in production. No worker or queue dispatcher is included.

## Migration order

`20261212120400_create_agent_jobs.sql` is provisional. It follows evidence and services (`20261212120000`), policy analysis (`20261212120100`) and the applied preferences version (`20261212120200`). Its SQL depends on `auth.users`, `auth.uid()`, `auth.jwt()`, `services`, `policy_analyses` and `pgcrypto` in `extensions`. The migration installs the extension if absent and stops if it is already installed in another schema. Evidence fingerprints are an independent prerequisite of the downstream import transaction.

Lathikaa's documented fingerprint filename uses `20261212120200`, already occupied by preferences. Reserve `20261212120300` as the proposed fingerprint version and confirm both slots with Lathikaa before finalizing either filename. Her fingerprint file is absent from this checkout and its local `origin/feature/lathikaa` ref. The atomic import migration must come after both the fingerprint and jobs migrations. Recheck branch files and the target migration history at joint review.

## Server interface

Import `createJobRepository`, `JobRepositoryError`, and types `JobType`, `JobResultRef` and `JobFailureCode` from `@/lib/server/jobs/repository`. Pass the ordinary session-aware client from `@/lib/server/supabase/server` and the ID obtained from `@/lib/server/auth`. Never use a request-supplied owner ID.

| Method | Behavior |
|---|---|
| `createJob(type, id?)` | Creates a real `QUEUED` job with progress 0. Reusing the same owner-scoped ID and type returns its current state. A type mismatch conflicts. Omit the ID only for a new operation that does not need retry reconciliation. |
| `startJob(id)` | Claims an owned `QUEUED` job as `RUNNING`. Only one competing start can succeed. |
| `completeJob(id, refs)` | Changes an owned `RUNNING` job to `SUCCEEDED` with progress 100 and validated result refs. |
| `failJob(id, code)` | Marks an owned queued or running job as `FAILED`. Stores an allowlisted code and returns a fixed message. |
| `getJob(id)` | Returns the owned contract `Job` or `null`. The poll route returns the same 404 for a missing or foreign job. |

Terminal states cannot be changed. Progress is 0 until success. Discovery completion accepts up to 100 distinct owned service IDs, including an empty set after a successful analysis with no grounded findings. Policy completion accepts one `policy` ref using an owned service ID with a persisted successful analysis. Recommendation and response types can queue, start or fail. Their completion stays disabled until their result tables and ownership checks are reviewed. The referenced rows are locked through completion. Later deletion remains possible, so references are historical.

Reads use the caller's RLS session and an explicit owner filter. There are no direct application write grants. `mutate_my_agent_job` derives identity from `auth.uid()`, requires the `authenticated` JWT role and matches it to the owner in a signed command. HMAC-SHA-256 covers the owner, expiry, operation scope, job ID and all mutation parameters. The server issues a 30-second proof and the database rejects expired proofs and expiry times more than 60 seconds ahead. The reusable key stays out of Data API requests, and a proof for one owner cannot authorize a different session. The RPC uses an empty search path and accepts only fixed failure codes. Only `authenticated` has EXECUTE. No service-role client is used.

The writer is disabled until an authorized operator provisions a random 32-byte key in the private `afteryou_jobs_private.writer_key.secret` column and sets its exact lowercase hex equivalent as the server-only `AFTERYOU_JOB_WRITER_KEY`. Use secret storage and an approved parameterized provisioning path. Redact RPC payloads and proofs from tracing and keep the reusable key out of logs, builds and migrations. Coordinate rotation of both copies and verify hosted logging before enabling writes. A root-key compromise would let someone with an authenticated session forge commands for that session, so rotate both copies if exposure is suspected. Reads do not need the key.

```ts
const user = await requireVerifiedUser();
const jobs = createJobRepository(await createSupabaseServerClient(), user.id);
const job = await jobs.getJob(jobId);
// In the reviewed worker flow, claim the persisted job before starting any AI work.
const running = await jobs.startJob(jobId);
```

`requireVerifiedUser` comes from `@/lib/server/auth`. For a standalone job, keep a stable server-generated ID before calling `createJob(type, id)` and reuse it after an ambiguous response. Inspect the persisted state before retrying a transition. A repeated `startJob` or terminal write conflicts. A lost `startJob` response does not grant permission to run work a second time.

## Proposed L3 and L4 transaction boundaries

**L3 import.** Use one narrowly scoped, reviewed authenticated SQL RPC for the write. Bind its own authorization to the full normalized import and use a stable job ID before the first attempt. In the transaction derive the owner, claim per-owner fingerprints, and write the import, owned evidence and `DISCOVERY` job. The shared mutation can participate in that transaction using a signed `create` command. The inner proof authorizes only the job mutation. Return HTTP 202 with `ImportResult` after commit. If any step fails, evidence and job creation roll back together. Agree on idempotency for duplicate-only submissions, durable job input association, and how L4 reuses the import-created job under the existing public contract.

**L4 Discovery.** Establish and claim a persisted job before calling the provider. Read and verify the exact owned evidence IDs, then run the bounded agent outside the database transaction. In one reviewed completion RPC, independently authorize the full service and link write, recheck owned evidence, upsert services by an agreed stable per-owner identity, and insert same-owner `service_evidence` links idempotently. Complete the job in that transaction, using only the owned service IDs actually persisted. A conflict or failed link rolls back the service writes and completion together. Check persisted status after an ambiguous response before recording a normalized failure in a separate transaction. An idle or abandoned job remains in its current state. Polling never resumes it or marks it successful. Agree on a lease, fencing and stale-job recovery before enabling durable asynchronous processing.

## Verification before integration

In a disposable in-memory PostgreSQL runtime, nine SQL scenarios passed using synthetic roles and caller claims. These covered signature tampering, expiry, cross-owner proof replay, wrong JWT role, anonymous denial, owner-only reads, denied direct updates, indistinguishable foreign and missing jobs, cross-owner references, duplicate creation and refs, normalized failure input, terminal immutability, rollback of a service insert composed with a failed completion, and fail-closed policy and unsupported reference handling. The full offline suite passed 118 tests, including 12 focused repository and HTTP tests.

Verify JWT and Data API behavior on an approved Supabase target with two ordinary authenticated users. Exercise competing transitions with independent connections. Once the downstream RPCs exist, verify a failing import rolls back evidence and job together, and a failing service link or terminal transition rolls back the Discovery writes. Run both production workflows end to end before closing integration.

Database design references [Supabase database functions](https://supabase.com/docs/guides/database/functions), [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [PostgreSQL pgcrypto](https://www.postgresql.org/docs/18/pgcrypto.html).
