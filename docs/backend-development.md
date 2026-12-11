# Backend handoff

Run `npm ci`, `npm run test:contracts`, and `npm run test:backend`. Import shared schemas and the `routes` registry from `src/lib/contracts`; use `fixtures/synthetic.ts` and `MockAiProvider` to test without pages, Supabase or Groq. The frontend HTTP journey test (`npm run test:frontend`) is an executable reference for request/response shapes and status transitions. Implement route ownership checks and Supabase repositories under server directories. No production routes, database migrations or real Groq calls exist yet. Coordinate any shared contract or dependency change.

Use `requireSupabaseConfig()` only when live backend functionality needs Supabase. It reports a sanitized configuration error when the public URL or anon key is absent. Do not resolve credentials at import or build time.
