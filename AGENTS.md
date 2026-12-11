# AfterYou collaboration

## Full-stack feature ownership

Lathikaa owns Discovery & Intelligence end to end: landing page, authentication, shared application shell and navigation, design system, dashboard, evidence import and validation, Discovery Agent, digital footprint graph, digital relationships, service details, Policy Intelligence Agent and privacy findings. Her ownership includes the corresponding UI, routes, server modules, agents, database migrations and tests. She also owns shared authentication utilities and Supabase client setup.

Thulasi Ram owns Decision & Action end to end: privacy preferences, Decision Agent, personalised recommendations, approval and rejection, request preparation, supported execution, Monitoring Agent, response analysis, request tracking, timelines and follow-up actions. His ownership includes the corresponding UI, routes, server modules, agents, database migrations and tests. He also owns the common Groq adapter and reusable AI orchestration utilities.

Both jointly own shared API contracts, synthetic fixture interfaces, existing combined MSW state and handlers, database architecture, common job infrastructure, dependency changes, project configuration and integration decisions. See `docs/feature-ownership.md` for the exact file and endpoint map and `docs/database-schema.md` for table and migration ownership.

Do not modify the other developer's feature files without coordination. Discuss cross-feature schema or API changes before implementation. Shared API contracts are frozen only after joint approval; breaking changes require both developers' approval. Coordinate dependency changes and edits to shared files. Avoid unnecessary refactoring and do not overwrite another developer's changes. Do not force-push or rewrite shared Git history. Never commit credentials or personal data. Validate changes before committing. Do not copy complete existing applications.

## Branches

`main` is the stable release; `develop` is integration; `feature/lathikaa` and `feature/thulasi` are the proposed full-stack branches. Both feature branches should originate from the same approved foundation commit. The current `feature/frontend` branch is a legacy name to reconcile during joint review. Do not create, rename or delete branches as part of this documentation change.
