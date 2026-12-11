# AfterYou

Evidence-driven, human-supervised privacy management. This repository currently contains the Phase 0 shared foundation, not a production application.

## Setup

Use Node 20.20.2 and npm 10.8.2 locally. Run `npm ci`, then `npm run dev:mock` for frontend work. Open `/mock-smoke` to confirm browser interception. No credentials are needed for mock work. For future live integrations, copy `.env.example` to `.env.local`; never commit it. The App Router mock gate starts MSW before dependent requests.

Validation: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:contracts`, `npm run test:frontend`, `npm run test:backend`, `npm run build`. Playwright tests use `npm run test:e2e` once a journey is implemented.

Both developers own complete full-stack feature slices. See `docs/feature-ownership.md` for file and endpoint ownership, `docs/database-schema.md` for the proposed shared Supabase schema, and the rest of `docs/` for contracts, architecture, security and handoff instructions. Database migrations and product features are not implemented by the ownership revision.
