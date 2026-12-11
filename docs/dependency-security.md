# Dependency security audit (11 December 2026)

`npm audit` initially found 17 findings: 5 moderate, 9 high, 3 critical. After direct updates to Next 15.5.29, Mailparser 3.15.4, Playwright 1.66.0, Vitest 4.1.12 and Zod 4.6.7, the full audit has 8: 5 moderate, 3 high, 0 critical. `npm audit --omit=dev` has 7: 5 moderate, 2 high, 0 critical. No `npm audit fix --force` was used.

| Finding | Initial path and status | Current status and applicability | Remediation |
|---|---|---|---|
| Playwright | `@playwright/test → playwright`, high, dev | Cleared by 1.66.0 | Patched |
| Vitest mocker | `vitest → @vitest/mocker`, moderate, dev | Cleared by 4.1.12 | Patched |
| Cheerio | `cheerio@1.1.2 → cheerio-select@2.1.0 → css-select@5.2.2 → css-what@6.2.2`, four moderate entries, production | Remains. Affected CSS selector parser; the planned policy parser should use fixed selectors and cap input size. No patched Cheerio 1.x path is offered by audit. | Avoid untrusted selectors; reassess Cheerio when a compatible fix exists. Audit suggests a breaking downgrade to 0.22.0, which is unsuitable without evaluation. |
| Mailparser | `mailparser → linkify-it / nodemailer`, three high entries, production | Cleared by 3.15.4 | Patched; parsing remains backend-only with input limits |
| Next.js | `next@15.5.12` critical initially, production | Now moderate on 15.5.29. Audit suggests Next 16.5.1, a framework major upgrade excluded from this phase. The foundation currently has no production API routes, middleware, image optimization use, or server actions. | Review specific Next advisories and upgrade Next in a planned compatibility pass before production deployment. |
| PostCSS | `next → postcss@8.4.31`, high, production | Remains. Next pins a nested version. Tailwind and Vite use patched 8.5.35. Current foundation processes local CSS only; policy CSS is not processed by PostCSS. | Upgrade Next when compatible; do not force a nested override that leaves an invalid dependency tree. |
| Sharp | `next → sharp@0.34.5`, high, production | Remains. Image optimization is unused in this foundation, but future remote/untrusted images would increase exposure. | Keep untrusted image optimization disabled; upgrade Next/Sharp compatibly before enabling it. |
| tar | `@tailwindcss/postcss@4.1.12 → @tailwindcss/oxide@4.1.12 → tar@7.5.24`, high, dev/build only | Remains, absent from `--omit=dev`. No application tar extraction. | Update Tailwind oxide when a compatible patched release is available; keep build inputs trusted. |
| tinypool | `vitest → tinypool`, critical, dev | Cleared by Vitest 4.1.12 | Patched |
| Zod | `zod`, high, production | Cleared by 4.6.7; type checks and tests pass. | Patched; continue bounding request body size before validation |

The rows account for each of the 17 initial audit package entries; grouped entries share a dependency path. The eight current package entries are Cheerio, cheerio-select, css-select, css-what, Next, PostCSS, Sharp and tar. The two current high production entries (PostCSS and Sharp) are blockers for a live deployment review, despite limited applicability to the Phase 0 mock harness. Use `npm audit --json` for the advisory list and installed-version ranges. Audit counts are time-sensitive.
