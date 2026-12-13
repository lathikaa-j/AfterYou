# AfterYou agent entry point

AfterYou is an evidence-driven, human-supervised, multi-agent personal privacy application for Rack It Up 2026 (11 December 2026, 6 PM IST to 13 December 2026, 6 PM IST). The shared foundation is approved; verify code before describing a product feature as working. Use VS Code, Codex and ChatGPT for development. The former name ConsentTrace is retired.

## Read before changing code

1. Read this file, then [PRD](docs/PRD.md), [architecture](docs/architecture.md), [rules](docs/RULES.md), [tasks](docs/TASKS.md), and [memory](docs/MEMORY.md).
2. Read [design](docs/DESIGN.md) before UI work. Read relevant specialist documents under `docs/` and inspect actual code, tests, branch, ownership, and task acceptance criteria.
3. Make focused changes; run appropriate checks. Update `docs/TASKS.md` when status changes, `docs/architecture.md` or `docs/DESIGN.md` when implementation changes, and `docs/MEMORY.md` after significant progress, decisions, or handoffs. Do not mark work complete from a contract or mock alone.

### L8 visual direction

Option A takes inspiration from Undertone by Jitu Raut for a calm sky-blue gradient, glass navigation, editorial typography, whitespace, rounded controls and purposeful motion. AfterYou must be independently designed and implemented, not a pixel-perfect clone. [DESIGN](docs/DESIGN.md) is the authoritative token and interaction specification; its [reference audit](docs/design/undertone-reference.md), [page map](docs/design/page-specifications.md), [components](docs/design/components.md), [motion](docs/design/motion.md), and [acceptance checklist](docs/design/ui-acceptance.md) apply before UI changes. Do not import/remix the template or copy its code, assets, logos, illustrations, writing, animation files, full compositions or demos. Create original AfterYou layouts/graphics/animations with the existing Next.js, React, Tailwind and Motion stack; use appropriately licensed fonts/assets. Do not claim estimated values are measured. Preserve product truth, accessible states, route ownership, synthetic/production separation and false production readiness gates. L8-A is documentation only; implementation requires its own validation.

## Ownership and collaboration

Lathikaa J owns Discovery & Intelligence end to end: landing, signup/login/email confirmation and session management, protected routes, shared shell and design system, dashboard aggregation, evidence, Discovery Agent, graph, services, Policy Intelligence and findings, including corresponding UI, routes, server modules, migrations and tests. She maintains shared auth utilities and Supabase browser/server clients, and coordinates Vercel deployment and presentation.

Thulasi Ram owns Decision & Action end to end: preferences, Decision Agent, recommendations, approval, requests, supported execution, Monitoring Agent, responses, tracking, statistics and follow-up, including corresponding UI, routes, server modules, migrations and tests. He maintains the common Groq adapter and reusable AI orchestration, administers the shared Supabase project, and is the designated operator for approved remote migrations. Start with [T1](docs/TASKS.md) without waiting for unrelated database or visual decisions.

Both must review shared contracts, synthetic fixture interfaces, combined MSW state and handlers, database architecture, shared jobs and audit infrastructure, response-evidence and dashboard query interfaces, dependencies, project configuration, integration decisions, and cross-cutting documentation. See [feature ownership](docs/feature-ownership.md) and [database schema](docs/database-schema.md). Do not edit the other's feature files without coordination. Discuss cross-feature schema or API changes before implementation. The shared foundation is approved; focused interface decisions remain. Breaking contract changes need both developers' approval.

## Build and constraints

### Mandatory development quality gates

Before each implementation phase, inspect `tsconfig.json` (including its target), installed dependency versions, shared types/Zod contracts, and the real signatures and exports being used. Check compatibility with the installed Next.js and language target; do not assume newer APIs work here. During implementation, type agent, API, persistence and provider boundaries explicitly, preserve literal unions, prefer schema-derived types, validate untrusted values, and handle null and undefined. Avoid `any`, unsafe casts, `@ts-ignore`, `@ts-nocheck`, weaker strict settings, and contract changes made only to silence type errors.

Run `npm run typecheck` after each meaningful unit when execution permits; fix errors immediately and run focused tests. Every implementation phase requires actual passing results from `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and `git diff --check` before it can be called locally validated. Passing Vitest alone does not establish compilation or build readiness. If the Windows sandbox blocks Node, use the supported command approval mechanism where available; never change system permissions or the Node installation to work around it. If still blocked, perform a focused static review, list unrun checks, mark validation pending, and give PowerShell commands for a normal terminal. Do not report unexecuted checks as passing, weaken tests, change approved contracts, upgrade dependencies without approval, or alter `tsconfig.json` to suppress implementation errors.

Thulasi's local runtime is Node 20.20.2 and npm 10.8.2; intended Vercel production runtime is Node 24.x. `npm ci`; `npm run dev:mock` for credential-free development; `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; `npm run test:contracts`, `npm run test:frontend`, and `npm run test:backend` for focused checks. `npm run test:e2e` needs an implemented journey and browser setup. See [rules](docs/RULES.md), [security](docs/security.md), and [dependency security](docs/dependency-security.md).

Never expose or commit credentials or personal data, read `.env.local` for documentation, delete existing data without authorization, or copy a complete existing application. Validate input and AI output, enforce owner-scoped authorization and RLS, and require deterministic server approval and idempotency for consequential actions. Keep synthetic mocks separate from live processing.

`main` is stable, `develop` is integration, and `feature/lathikaa` and `feature/thulasi` are the proposed full-stack branches. `feature/frontend` is a legacy name pending joint reconciliation. Do not create, rename, or delete branches as part of documentation work. Never force-push or rewrite shared history. Do not commit, push, merge, or apply remote migrations automatically; obtain explicit authorization for those operations. Coordinate shared files and remote migrations. See [Git workflow](docs/git-workflow.md).
