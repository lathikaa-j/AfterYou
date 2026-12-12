# Production authentication (L1)

Lathikaa's `feature/lathikaa` branch contains the L1 browser client, session-aware server client, Auth helpers, callback, and minimal protected `/app` route. This is implemented code; live Supabase verification remains pending. No profile table is needed to authenticate. A future `profiles` migration follows `docs/database-schema.md` and must be reviewed before Thulasi applies it remotely.

Use `createSupabaseBrowserClient()` from `@/lib/client/supabase` in browser interactions. Use `await createSupabaseServerClient()` from `@/lib/server/supabase/server` for user-scoped, RLS-backed queries. Use `await getVerifiedUser()` from `@/lib/server/auth` to receive a Supabase verified `User` or `null`; `requireVerifiedUser()` returns a verified `User` or throws `AuthenticationError`. For API routes, return `unauthorisedResponse()` on missing identity; it emits the existing error envelope with HTTP 401 and `UNAUTHORISED`. `isOwnedBy(user.id, row.user_id)` is a supplemental same-owner check. Always filter queries by `user.id` and retain RLS; never accept a browser-supplied owner ID.

Example:

```ts
const user = await getVerifiedUser();
if (!user) return unauthorisedResponse();
const supabase = await createSupabaseServerClient();
const { data, error } = await supabase.from("user_preferences").select("*").eq("user_id", user.id);
```

`/signup` sends a confirmation email; it does not assume a session. `/login` signs in with a password. The retained default confirmation template redirects to `/auth/complete`, where the browser client can process the session in a URL fragment and then verify the user. `/auth/callback` also accepts a PKCE code or signup `token_hash` if the email flow is changed later, but the default template does not rely on that route. Login and completion validate local destinations. `/app` verifies the user on the server even though `src/middleware.ts` refreshes cookies and redirects guests. Logout uses Supabase sign-out and refreshes navigation. Mock MSW auth remains confined to its existing synthetic API and is never accepted by production Auth.

Supabase Site URL is `http://localhost:3000`; the default email template is retained and no remote setting was changed. Before L9 live testing, verify that `http://localhost:3000/auth/complete` is allowed as an Auth redirect URL, along with the eventual deployed origin's `/auth/complete`. Keep email confirmation enabled. The default Supabase email service has sending and recipient restrictions and is unsuitable to assume for public deployment; verify current project limits and plan approved SMTP before inviting public users. Test with a dedicated non-personal account: sign up; confirm the email; log in; refresh `/app`; open `/app` in a fresh unauthenticated browser; log out; confirm `/app` redirects; try an expired confirmation link. Live verification is deferred to L9.

Latest local validation reported by Lathikaa: 20/20 Vitest tests across six files (6/6 Auth), ESLint and Git whitespace passed; the Next.js 15.5.29 production build passed and recognized `src/middleware.ts` (73.9 kB) and `/auth/complete`. Standalone TypeScript then failed only on direct assignments to the read-only `NODE_ENV` property in the middleware test. Those assignments now use Vitest `vi.stubEnv` and `vi.unstubAllEnvs`; results after this edit remain pending. Node.js middleware runtime is selected because Next.js 15.5 supports it and the Edge build warned about Supabase's `process.version`/`process.versions` references. Confirm build and Vercel behavior in L9. The sandbox's Node process fails with `EPERM` before package scripts start. Rerun in a normal VS Code PowerShell terminal: `npm run typecheck`, `npm run lint`, `npm run test -- tests/features/lathikaa/auth`, `npm run build`, and `git diff --check`.

Supabase redirect URL configuration, `/auth/callback` and `/auth/complete` allowlisting, live signup/confirmation/login/logout/session verification, default SMTP restrictions, and production callback configuration are deferred to L9. Do not request or change these during L1–L8.
