# L8 UI acceptance checklist

This is a future implementation gate, not a claim that L8-A changed UI. Review on the integrated branch with both feature owners. Capture 1440, 1024, 768, 390 and 360px viewports, 200% text zoom, keyboard-only navigation and reduced-motion mode. Use the [reference audit](undertone-reference.md) to assess visual atmosphere and consistency, not pixel-perfect fidelity or duplicated composition.

## Visual and responsive

- [ ] Public and protected surfaces share the approved palette, type, radius, spacing and glass/opaque navigation vocabulary; layouts and demonstrations are original to AfterYou.
- [ ] No Framer template import/remix or copied source, proprietary asset, illustration, logo, writing, animation file, complete composition or distinctive demo; external fonts/assets have suitable recorded licenses.
- [ ] Landing hero has pale outer atmosphere, rounded navy-to-ice stage, restrained signal motif, clear heading/CTA and readable transition into light sections.
- [ ] Mobile nav is operable at 360px, provides all routes, exposes current page, closes with Escape and preserves focus.
- [ ] Cards, forms, graph list, tracker and dialog avoid horizontal overflow at all tested widths; DOM order remains logical.
- [ ] Fonts load with fallbacks; licenses accompany any committed font files. Contrast meets WCAG AA targets specified in DESIGN; all controls have visible focus and 44×44px targets.
- [ ] Reduced motion removes decorative movement; no animation masks loading, errors or server results.

## Route and state matrix

- [ ] Public landing, login, signup, confirmation, complete and error/not-found views match [page specifications](page-specifications.md); Auth redirects remain correct.
- [ ] Dashboard renders available owner-scoped metrics even when aggregate request counts are unavailable; missing data never appears as zero.
- [ ] Import preview/confirmation, Discovery, footprint graph/details, policy findings, preferences, recommendations/approval, requests tracker/detail, handoff and monitoring preserve their existing status semantics.
- [ ] Each asynchronous region has loading, empty, failure/unavailable, retry and populated states; errors are announced without fabricated success.
- [ ] Graph has a keyboard-operable list alternative; evidence and policy show source, observation time, certainty and limits.
- [ ] Approval and rejection are distinct; material changes renew approval; PREPARED, handoff, SUBMITTED and company claims are visually distinct.
- [ ] Every synthetic card, graph, count, recommendation, request and timeline is labeled at point of use; production mode never pulls a synthetic fixture.
- [ ] Import, Discovery and policy production readiness gates remain false until separately approved and verified.

## Validation record required in L8 implementation

Record route/viewport screenshots or equivalent review notes, keyboard/zoom/reduced-motion checks, focused Playwright journeys, and actual results of `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and `git diff --check`. Do not mark visual or production behavior complete from this specification.
