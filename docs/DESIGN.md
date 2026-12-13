# AfterYou visual and interaction system — L8-A

**Status:** approved design direction and implementation specification; documentation only. Option A takes visual inspiration from [Undertone by Jitu Raut](https://www.framer.com/marketplace/templates/undertone/) across the landing page and authenticated application. AfterYou is an independently designed and implemented product, not a pixel-perfect clone. This does not claim the current UI implements the design. [Reference evidence](design/undertone-reference.md) separates observations from estimates and AfterYou decisions.

## Authority and scope

Use this document with [page specifications](design/page-specifications.md), [components](design/components.md), [motion](design/motion.md), and [UI acceptance](design/ui-acceptance.md). Product truth, security, ownership and frozen API contracts in [PRD](PRD.md), [rules](RULES.md), [feature ownership](feature-ownership.md), and [dashboard](dashboard.md) still govern behavior. Do not import or remix the Framer template. Do not copy its source code, proprietary assets, illustrations, logos, written content, animation files, complete page composition or distinctive product demonstrations. Create original AfterYou-specific layouts, components, graphics and animations independently with the existing Next.js, React, Tailwind CSS and Motion stack. Use only appropriately licensed fonts and external assets; record their licenses when added. Lathikaa owns shared visual system, landing, Auth, Discovery, graph, policy and dashboard. Thulasi owns preferences, recommendations, approvals, requests and monitoring; coordinate his visual changes without editing his feature files unilaterally.

The reference is an AI notetaker. AfterYou uses an original privacy signal motif: sparse linked dots and evidence paths, with no microphone, recording or audio product claims. The visual language is a pale sky-blue atmosphere, deep navy and blue gradients, floating glass navigation, large editorial typography, generous whitespace, rounded controls, soft borders/shadows and purposeful motion. AfterYou's page compositions and product demonstrations follow its privacy workflows rather than Undertone's layouts. The protected product uses the same language in its shell, page mastheads, cards and overlays, with restrained decoration around dense evidence and decisions.

## Token contract for L8 implementation

All values below are **AfterYou design decisions**, not extracted Undertone CSS. Implement as `--ay-*` custom properties, mapped into Tailwind v4 theme utilities when L8 implementation begins. Current `globals.css` and `components.json` do not contain this system; reconcile the current `cssVariables: false` setting deliberately. Keep semantic names in feature code.

| Role / token | Light value | Usage |
|---|---|---|
| `--ay-atmosphere` | `#DCEBFF` | Landing and Auth outer canvas |
| `--ay-navy-950` | `#061433` | Hero and shell dark field |
| `--ay-navy-900` | `#0C255D` | Gradient middle, navigation |
| `--ay-cobalt-600` | `#2457C7` | Brand, links, primary on light |
| `--ay-blue-400` | `#70A6F2` | Decorative gradient only |
| `--ay-ice-200` | `#C9E1FF` | Gradient end, gentle fills |
| `--ay-canvas` | `#F7F9FD` | App background |
| `--ay-surface` | `#FFFFFF` | Cards, forms, dialog |
| `--ay-surface-subtle` | `#EDF3FB` | Hover and grouping |
| `--ay-ink` | `#0B1730` | Main text |
| `--ay-ink-muted` | `#44546A` | Secondary text |
| `--ay-border` | `#CCD8E8` | Controls and dividers |
| `--ay-focus` | `#164FDB` | 3px keyboard focus ring |
| `--ay-success` | `#126D50` | Verified successful process state |
| `--ay-warning` | `#8A520A` | Review, pending, uncertainty |
| `--ay-danger` | `#A92739` | Errors and destructive actions |
| `--ay-info` | `#2054A7` | Informational status |
| `--ay-ink-subtle` | `#607189` | Metadata on light surfaces |
| `--ay-surface-elevated` | `#FFFFFF` | Dialogs and popovers |
| `--ay-interactive-hover` | `#1A46AA` | Primary hover |
| `--ay-interactive-pressed` | `#123985` | Primary pressed |
| `--ay-disabled-bg` | `#E5EAF1` | Disabled control fill |
| `--ay-disabled-ink` | `#56657A` | Disabled text with explanation |
| `--ay-graph-evidence` | `#2457C7` | Evidence relationship, labeled |
| `--ay-graph-inferred` | `#8A520A` | Inferred relationship, dashed and labeled |
| `--ay-chart-1` | `#2457C7` | Chart series 1 |
| `--ay-chart-2` | `#126D50` | Chart series 2 |
| `--ay-chart-3` | `#8A520A` | Chart series 3 |
| `--ay-chart-4` | `#A92739` | Chart series 4 |

Hero gradient: `linear-gradient(180deg, #061433 0%, #0C255D 45%, #2457C7 76%, #A9D0FA 100%)`. Pair status color with a pale tint and an explicit word/icon. Dark field text is white or pale blue; use opaque light surfaces behind small text. Do not put body text directly over the bright gradient. Glass navigation may use `rgba(6,20,51,.82)`, a 1px `rgba(255,255,255,.22)` edge, 18px backdrop blur and an opaque navy fallback. Validate final contrast in browser: normal text ≥4.5:1, large text and non-text indicators ≥3:1.

### Typography

Use self-hosted [Inter](https://github.com/rsms/inter) (SIL OFL 1.1) for interface and display sans, and [Newsreader](https://github.com/productiontype/Newsreader) italic (SIL OFL 1.1) for one short emphasized phrase in major marketing headings. Include license files if font files are added in L8; subset and preload only needed weights, use `font-display: swap`, and keep system-ui / Georgia fallbacks. No font files are added in L8-A. Evidence, data labels and actions always use Inter. Use tabular numerals for counts and times.

| Style | Desktop | Mobile | Line height / weight |
|---|---:|---:|---|
| Hero display | 72px | 42px | 1.04 / 600; one italic phrase |
| Page title | 48px | 34px | 1.1 / 600 |
| Section title | 32px | 26px | 1.18 / 600 |
| Card title | 20px | 18px | 1.3 / 600 |
| Body | 16px | 16px | 1.55 / 400 |
| Small / metadata | 14px | 14px | 1.45 / 400 |
| Micro label | 12px | 12px | 1.3 / 600; sparingly uppercase |

Never shrink evidence, privacy explanations or status text below 14px. Support 200% text zoom without clipped controls or missing actions.

Heading hierarchy: H1 uses page title; H2 section title; H3 card title; H4 18px/1.3/600; H5 16px/1.4/600; H6 14px/1.4/600. Tablet (768–1023px) uses 56px hero, 40px H1 and 28px H2. Body/captions/labels/buttons remain 16/14/14/16px across breakpoints. Headings use `letter-spacing: -.025em`, body `0`, micro labels `.08em`; controls use weight 600. Numerals use `font-variant-numeric: tabular-nums`.

### Layout and surfaces

Use a 4px spacing unit (4, 8, 12, 16, 24, 32, 48, 64, 96px). Container maximum 1280px, article/form reading width 680px, and 24px desktop / 16px mobile page gutter. The landing hero has 24px outer inset at desktop, 12px on mobile, minimum 680px desktop height and content-driven mobile height. Authenticated shell has a 72px desktop top bar, an optional 240px side rail at ≥1024px, and a single column mobile header. Card grids are 3 columns ≥1280px, 2 at 768–1279px, 1 below 768px; content order stays meaningful in DOM order. Breakpoints: 640, 768, 1024, 1280px; inspect at 360, 390, 768, 1024 and 1440px. Radius: control 12px, card 20px, hero 28px, pill 999px. Shadow: card `0 8px 28px rgba(6,20,51,.08)`, floating panel `0 18px 52px rgba(6,20,51,.16)`. Minimum target 44×44px. Layer tokens: base 0, sticky nav 20, popover 30, dialog 40, toast 50.

Public content and authenticated workspace both cap at 1280px; public editorial sections may narrow to 1040px, and prose to 680px. Desktop nav is a centered 64px pill with 24px internal padding; tablet retains a compact pill with fewer visible links; mobile uses a brand/menu pill at least 56px tall. Section vertical spacing is 96px desktop, 64px tablet, 48px mobile. Grid gaps are 24px desktop, 16px mobile. Card padding is 24px desktop and 16px mobile. Radius scale is 8/12/20/28/999px. Shadow scale is none/card/floating as specified. Proposed Tailwind v4 mapping: declare `--ay-*` values in CSS and expose semantic `--color-ay-*`, `--font-ay-sans`, `--font-ay-editorial`, `--radius-ay-*` and `--shadow-ay-*` in `@theme inline`; use `var(--ay-*)` as the source. This is an implementation instruction, not a code change.

Request lifecycle uses semantic tokens plus labels: PREPARED and handoff use info, awaiting response uses warning, SUBMITTED uses cobalt, company claim uses success with explicit “company says” copy, and FAILED uses danger. These are presentation mappings, not contract status changes. Charts use the four chart tokens with direct labels/patterns and accessible data tables.

## Interaction and truth rules

Use a dark glass pill for public navigation and a quieter opaque version in the protected shell. Active navigation is explicit with `aria-current`; mobile menu closes on route selection and Escape. Primary actions are filled pills; secondary actions are outlined or text; danger is reserved for real consequences. Every asynchronous region has loading, empty, unavailable/error and retry states. Skeletons preserve layout and have an accessible loading announcement. An unknown count shows **Unavailable**, never zero. A pending job says **Running**, not complete.

Evidence and findings show source, observed time, certainty (`OBSERVED`, `DECLARED`, `INFERRED`, `UNKNOWN`) and limits. Relationship lines have a textual explanation and list equivalent. Recommendation cards show rationale, linked evidence, uncertainty, alternatives and protected-service context. Approval and rejection remain separate; material edits renew approval. Request status distinguishes prepared, handed off, submitted, acknowledgement, company claim, failure and follow-up. `COMPANY_CONFIRMED` means a company claim, not proven deletion. Production and synthetic states never share a visual count or unlabelled result: place **Synthetic demo data** / **Simulated** at each relevant card, graph, timeline and action. Import, Discovery and policy production gates remain false until their separate readiness work is verified.

## Implementation handoff

Apply tokens and shared primitives first, then public/Auth surfaces, protected shell, Lathikaa pages, and Thulasi pages through joint review. Preserve route contracts and existing data semantics. Use Motion already installed for nonessential effects; obey [motion rules](design/motion.md). L8-A makes no runtime changes. Before calling an L8 implementation validated, run the five mandatory gates and the route/state checks in [UI acceptance](design/ui-acceptance.md).
