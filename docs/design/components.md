# Component design contract

Use the [DESIGN token table](../DESIGN.md) for exact color, type, spacing, radius and layering values. These are visual specifications for future L8 code, not claims of implemented components. Compose semantic HTML first; icon-only controls require names, and no state is conveyed by color alone. All interactive controls have visible keyboard focus and 44×44px targets. Use Lucide already installed for utilitarian icons; draw any privacy-signal motif as original CSS/SVG with decorative elements hidden from assistive technology.

Build components independently with the existing Next.js, React and Tailwind stack. They must not import or remix Undertone components, logos, illustrations, assets or source. Use only suitably licensed external assets and record licenses.

| Component | Shape / content | Variants and behavior |
|---|---|---|
| Brand mark | Original small signal/dot mark plus AfterYou wordmark; 24–32px mark | White on dark, navy on light; accessible link text |
| Public nav | Dark glass pill, 64px desktop height, centered links, right CTA | Sticky transition, active item, compact mobile menu with Escape and focus return |
| Protected shell | Opaque/soft-glass top bar and optional side rail; calm content canvas | Current route with `aria-current`, responsive drawer, logout/session state |
| Eyebrow/section label | 12px uppercase restrained tracking, optional index/dot | No all-caps paragraph text |
| Hero | Rounded dark gradient stage, center-aligned type, original abstract signal field | Desktop wide composition; mobile content-driven single column; decorative field never obstructs text |
| Page masthead | Compact navy-to-cobalt field with H1, summary and optional action | May flatten to light surface for dense evidence pages; keep same type hierarchy |
| Buttons | Filled cobalt or white pill; 12–16px horizontal padding; 44px minimum height | Primary, secondary outline, tertiary text, danger; hover, focus, disabled, loading; loading blocks duplicate submit |
| Inputs/selects | 12px radius, clear label/help/error, border and focus ring | Required/optional text, validation; never rely on placeholder as label |
| Checkbox/radio/switch | Large click area and explicit state text | Disabled explanation; keyboard operable; save result separate |
| Card | White 20px radius, subtle border/shadow, 24px desktop / 16px mobile padding | Interactive card uses a real link/button; selected state has border and text cue |
| Metric card | Label, tabular value or **Unavailable**, scope, source/time and optional trend | Synthetic label at point of use; zero only when query actually returns zero |
| Status badge | Text + icon + light semantic tint | Pending, running, completed, failed, unknown, simulated; specific contract status shown when material |
| Provenance badge | Certainty word plus source/time access | OBSERVED, DECLARED, INFERRED, UNKNOWN; tooltip is supplemental, not sole disclosure |
| Alert/banner | Strong text, explanation, next action | Info, warning, error, success; `role=alert` only for urgent new errors |
| Skeleton/empty/error | Layout-preserving skeleton; titled empty/error with specific next step | Loading announced; retry available; no cheerful zero for unavailable data |
| Tabs/filter chips | Clear selected state and count only when known | Roving keyboard focus or semantic links; mobile wrap/scroll with visible affordance |
| Search | Labeled input with clear action, results count if known | Debounced local filtering only where appropriate; no hidden results |
| Dialog/drawer | White elevated surface with title, description, actions | Focus trap, Escape where safe, focus return; destructive approval never closes without explicit decision |
| Toast | Short acknowledgement with status text | Never sole record of consequential result; persists long enough to read |
| Stepper | Actual completed/current/future states | Import and request stages only where supported; no fabricated progress percentage |
| Evidence row | Source, observed time, type, certainty, excerpt and limitations | Expand without losing context; sensitive content redaction respected |
| Discovery service card | Service identity, relationship reason, evidence count if known | Linked detail, confidence text, synthetic marker |
| Graph node/edge | Original blue/navy geometry, explicit selected state | List equivalent, edge explanation, pan/zoom controls; no color-only edge semantics |
| Policy finding | Claim/citation excerpt, URL/source, observed time, certainty and limitation | Highlight citation; no unsupported assertion of current behavior |
| Preference group | Heading, explanation and controls with save feedback | Read-only/disabled states explained |
| Recommendation card | Proposal, rationale, linked evidence, uncertainty, consequences, alternatives | Distinct approve/reject; protected service warning and review step |
| Draft editor | Bounded editable request text and destination, preview of final content | Material change invalidates previous approval; save/error states |
| Handoff panel | Channel, destination, copy/open action and explicit user step | Says **Prepared for you** or **Opened**, never **Submitted** without proof |
| Request tracker row | Service, request type, current contract status, latest event, next step | Responsive card on mobile; owner-scoped filters |
| Request timeline | Chronological events with time, actor/channel, status and evidence | Company claim and simulated event explicitly labeled; no decorative success inference |
| Monitoring panel | Response import, excerpts, classification, follow-up recommendation | Unknown/ambiguous states visible; no automatic disclosure or outreach |
| Charts | Restrained blue/semantic palette and labels outside graphic | Accessible table/list of same data; no chart for unavailable aggregate |
| Textarea/file upload | Same input border and label system; preview file type/size before use | Drag/drop has equivalent button; rejected format and size have inline error |
| Icon button | 44px round/square hit area with 18–20px icon | Accessible name, tooltip supplemental, disabled explanation |
| Confirmation dialog | Same dialog surface with concise consequence and exact action | Safe cancel, separate danger/approval control, focus trap and return |
| Service detail panel | White 20px panel, service heading, relationship reason, evidence/policy sections | Mobile full-width; preserve return to selected graph/list item |
| Evidence citation | Small numbered anchor, excerpt and source/time | Keyboard target; link opens/scrolls to exact citation |
| Monitoring event card | Status text, time, source excerpt, interpretation and next step | Distinguish claim, partial and unknown; simulated marker |
| Table | Light dividers, sticky header only where useful, 14–16px cells | Collapse to cards or horizontal scroller with visible affordance; semantic header cells |
| FAQ accordion | Light card row with question, chevron and answer | Native button, `aria-expanded`, keyboard/zoom support; public page only if real content exists |
| Footer | Dark navy or light calm surface, brand, truthful links and privacy note | Stacked mobile columns; no dead legal/support links |

Shared primitives belong to Lathikaa's design system. Thulasi applies them to his owned feature files after coordination. A primitive must not bypass server approval, owner-scoped queries, frozen status unions or production readiness gates.
