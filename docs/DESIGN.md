# UI and experience handoff

Lathikaa owns the shared design system, application shell, navigation and authentication UI. This document records current evidence and desired behavior; it does not authorize a redesign.

## Verified foundation

`src/app/page.tsx` is a plain "Shared foundation ready" page. `src/app/layout.tsx` wraps children with `MockGate`; `src/app/mock-smoke/page.tsx` displays a synthetic session result. `src/app/globals.css` imports Tailwind v4, uses a light color scheme and Arial fallback. `components.json` configures shadcn/ui `base-nova`, neutral base color, CSS variables off and Lucide icons. There are no implemented application navigation, reusable UI primitives, brand tokens or feature page layouts yet.

Team decision: implement functional features first, then refine branding and visual design. Brand name: AfterYou (former name ConsentTrace is retired). Final logo, palette, type scale, spacing scale, breakpoints and page layouts: **TBD — Lathikaa**. Use existing reusable UI components and styling conventions meanwhile; undecided branding does not block functional implementation. Do not treat the shadcn configuration as an approved final visual design.

## Required patterns for feature design

- Provide a shared shell with clear navigation among dashboard, discovery/services, recommendations, preferences and requests; use responsive layouts and visible current location. Final layout: TBD — Lathikaa.
- Every async view needs loading, empty, error and retry states. Indicate when a job is still running and when a response is simulated. Do not present HTTP 202 as completed work.
- Use semantic controls, visible focus, keyboard navigation, accessible names and status announcements. Graph content also needs a navigable list or equivalent text representation.
- Evidence and findings display source, observation time and OBSERVED / DECLARED / INFERRED / UNKNOWN labels with plain-language limitations. Digital graph edges must reveal why they exist; opening a node exposes service evidence and uncertainty.
- Recommendation cards show proposed action, rationale, linked evidence, uncertainty, consequences, alternatives and protected-service context. Approval and rejection are distinct, keyboard accessible actions; approval leads to a reviewable prepared request. A material action or destination edit requires renewed approval.
- Request timelines distinguish PREPARED, SUBMITTED, company acknowledgements and claims, and failures. Company confirmation must read as a claim, not proven deletion. Show the channel and whether an action was simulated or handed to the user.
- Synthetic fixtures and demo flows carry visible "Synthetic demo data" or "Simulated" labels at the point of use.

See [PRD](PRD.md) for user journeys, [API contract](api-contract.md) for statuses and [tasks](TASKS.md) for implementation ownership.

L5 functional graph checkpoint (12 December): `/app/footprint` now has React Flow service relationships, deterministic radial layout, search/relationship filters, keyboard-accessible synchronized list and owner-scoped service details with linked evidence. `GET /api/services/:id` uses the existing Service contract. Mock mode uses the same graph types and a labeled synthetic journey. See [digital footprint graph](digital-footprint-graph.md). Final visual design remains deferred; no new schema or production gate change.
