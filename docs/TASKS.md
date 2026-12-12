# Hackathon implementation tracker

Rack It Up 2026 runs 11 December 2026, 6 PM IST to 13 December 2026, 6 PM IST. Priorities: P0 essential MVP, P1 important, P2 stretch. Statuses: TODO, IN PROGRESS, BLOCKED, DONE. **Repo verified** means inspected at `f1837ab` on 12 December; **team reported** records the handoff, not inspected production behavior. Do not mark a production feature DONE from a mock or report alone. [Memory](MEMORY.md) holds verification history.

| ID | Milestone / task | Priority | Owner | Depends on | Acceptance / evidence | Status |
|---|---|---|---|---|---|---|
| SH-01 | Product concept, five-component architecture, stack and full-stack ownership foundation | P0 | Joint | — | Team approved; ownership and architecture docs inspected | DONE |
| SH-02 | Shared Next.js foundation, Zod/TypeScript contracts, fixtures, stateful MSW, provider abstraction, mock provider and test harness | P0 | Joint | SH-01 | Repo verified; synthetic HTTP journey only; historical tests passed, recent restricted-shell run blocked | DONE |
| SH-03 | Shared Supabase project and access setup; Groq API selection and configuration; remote operator selection | P0 | Joint; Thulasi administers | SH-01 | Team reported project, email settings, Lathikaa access/env and Groq setup; no live feature implementation implied | DONE |
| SH-04 | Focused shared job, audit, dashboard query, response-evidence and cross-feature migration interfaces | P0 | Joint | SH-02 | Shared job interface and L3/L4 transaction proposals are ready for joint review. Other interfaces remain pending. | IN PROGRESS |
| DI-01 | Landing, signup/confirmation/login/logout, protected routes, shared Supabase clients and shell | P0 | Lathikaa J | SH-03 | L1 Auth code implemented on feature/lathikaa; validation and live verification pending; full shell remains pending | IN PROGRESS |
| DI-02 | Evidence import, parsing, validation and provenance | P0 | Lathikaa J | DI-01 | L3 parsers, safe preview, manual/mock UI and read interface implemented; production import awaits shared job writer and atomic persistence | BLOCKED |
| DI-03 | Discovery Agent, service relationships and details | P0 | Lathikaa J | DI-02 | L4 independent agent, evidence preparation and mock UI implemented; production jobs and atomic service persistence pending | BLOCKED |
| DI-04 | Policy Intelligence Agent and findings | P0 | Lathikaa J | DI-03 | Safe supported retrieval, attributed claims and grounded channels; tests | TODO |
| DI-05 | Footprint graph and dashboard aggregation | P1 | Lathikaa J | DI-03, SH-04 | Accessible graph/list implemented and locally validated; dashboard aggregation and hosted ownership verification pending | IN PROGRESS |
| T1 | Shared Groq adapter and AI infrastructure | P0 | Thulasi Ram | SH-02 | Implemented locally behind unchanged `AiProvider`; strict schema/Zod validation, fast/reasoning models, safe errors, timeout/cancellation, bounded retry/429 handling, in-process concurrency and shared factory. Offline backend 28/28, contracts 4/4, typecheck, lint and build passed on 12 Dec; no live call or cross-branch integration | DONE |
| T2 | Privacy preferences | P0 | Thulasi Ram | DI-01, DB-01 | MVP verified. Production migrations recorded, authenticated saving and reloading passed, and two ordinary sessions passed direct RLS and preference RPC checks. Post-write fault injection, retained synthetic fixtures and large-account pagination remain tracked in [T2 integration](preferences-integration.md). | DONE |
| T3 | Privacy Decision Agent | P0 | Thulasi Ram | T1, T2, DI-03 | Grounded generation, owned reads, synthetic review UI and atomic recommendation job transactions implemented locally. Hosted migration, two-user RLS and authenticated end-to-end verification remain pending. [T3 handoff](decision-agent.md) | IN PROGRESS |
| T4 | Human approval centre | P0 | Thulasi Ram | T3 | Explicit approval/rejection, owner/state enforcement, atomicity and duplicate prevention; material changes renew approval; tests | TODO |
| T5 | Privacy request preparation | P0 | Thulasi Ram | T4, DI-04 | Grounded, minimal-data draft can be reviewed/edited and persisted; PREPARED never means submitted; tests | TODO |
| T6 | Supported execution and external handoff | P0 | Thulasi Ram | T5 | Genuine execution only for supported channel; otherwise transparent copy/page/composer/settings handoff; validated destination, owner, approval, idempotency and accurate events; tests | TODO |
| T7 | Monitoring Agent and company response analysis | P0 | Thulasi Ram | T6, SH-04 | Import/preview, grounded excerpts and persisted outcome; distinguish acknowledgement, more information, partial, company-confirmed, rejection, ambiguity and follow-up using existing contract statuses; no automatic disclosure or invented completion; tests | TODO |
| T8 | Privacy request tracker | P0 | Thulasi Ram | T5, T7 | Owner-scoped list, details, filters, actual event timeline, approvals, responses and pending actions; tests | TODO |
| T9 | Dashboard integration support | P1 | Thulasi Ram | T3, T8, SH-04 | Recommendation/request statistics and recent events through agreed interface for Lathikaa's dashboard; no competing dashboard API or invented risk score | TODO |
| DB-01 | Joint schema approval and owner-scoped migrations/RLS | P0 | Both; feature files by owner, Thulasi remote operator | DI-01, SH-04 | Joint schema approval complete; Evidence/services, policy and preferences reported applied; two-user RLS reported by Thulasi. Fingerprint and later migrations remain unapplied or unverified here | IN PROGRESS |
| DB-02 | Shared job and audit implementation | P0 | Joint | SH-04, DB-01 | Owner-scoped jobs and polling implemented locally. [Migration and transaction handoff](agent-jobs.md) pending joint review, database and downstream verification. Audit work remains pending. | IN PROGRESS |
| IN-01 | Integrate one MVP journey | P0 | Joint | DI-04, T8, DB-02 | Evidence → recommendation → approved prepared request → response tracking, visibly synthetic where simulated; no hardcoded success | TODO |
| SE-01 | Security, AI evaluation and cross-user tests | P0 | Joint; Thulasi leads AI evaluation | IN-01 | Validation, prompt injection/SSRF, approval/idempotency, two-user RLS and failure tests | TODO |
| SE-02 | Recheck production dependency advisories | P0 | Joint | — | Fresh audit reviewed before live deployment; historical record in dependency-security.md | TODO |
| DP-01 | Vercel deployment, demo and submission | P0 | Lathikaa J coordinates; joint demo | IN-01, SE-01, SE-02 | Node 24.x build/smoke check and rehearsed synthetic-labelled journey | TODO |
| ST-01 | Expanded sources, policy comparison and follow-up automation | P2 | Feature owner by slice | DP-01 | Scope and tests after MVP stability | TODO |

**T1 is complete locally; production Groq and shared jobs are integrated in this branch.** The synthetic MSW journey is not a production end-to-end journey.

L4-A (12 December): fingerprint migration renamed to `20261212120300`. Thulasi reports the first three migrations applied and two-user RLS tested. L3/L4 atomic integration and joint migration decisions remain pending. Keep DI-02, DI-03 and DB-01 open.

L4-A.1 (12 December): fingerprint correction prepared for joint review; database trigger, existing-row backfill, duplicate abort and preflight are implemented in unapplied SQL. Isolated PostgreSQL and hosted preflight remain pending; do not mark DB-01 complete.

L4-C (12 December): atomic production import code and unversioned SQL draft prepared. `20261212120700` is not approved; the route remains safely unavailable. Fingerprint/jobs/atomic import migration application, writer setup and hosted isolation/transaction checks are pending. DI-02 stays BLOCKED. See [evidence import](evidence-import.md).

L4-D (12 December): guarded Discovery orchestration, consent enforcement, service planning and atomic SQL draft prepared. Production remains disabled pending migration approval, SQL/hosted verification, writer setup, canonical host/confidence decisions and L4-C activation. DI-03 stays BLOCKED. See [Discovery Agent](discovery-agent.md).

L5 (12 December): functional footprint graph and service detail route implemented; owner-scoped evidence inspection, accessible list, search/filter and mock journey added. DI-05 remains IN PROGRESS pending dashboard aggregation and live owner-scoped verification; all five local gates and both browser smoke journeys passed. See [digital footprint graph](digital-footprint-graph.md).
