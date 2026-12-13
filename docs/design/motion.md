# Motion specification

Motion adds atmosphere and orientation; it never signals completion without a confirmed state transition. Use installed Motion 12 where component state requires it and CSS for simple hover/focus. Prefer opacity and transform; avoid animating layout-heavy graph edges, large blur filters or decorative fields during scroll. No new dependency is authorized by L8-A.

All sequences below are original AfterYou motion proposals inspired by Undertone's calm pacing. Do not copy its animation files, exact choreography or distinctive demos. Implement with the existing Motion stack.

| Element | Trigger | Proposed motion | Duration / easing |
|---|---|---|---|
| Public hero eyebrow, heading, description, CTAs | Initial entry, once | Staggered 12–18px rise plus opacity, in reading order | 320–520ms, ease-out, 60ms stagger |
| Ambient signal bars | Initial entry | One quiet opacity reveal; then static | 600ms |
| Navigation | Scroll past hero title | Background opacity/blur transition; position remains predictable | 180ms ease-out |
| Card reveal | First viewport entry | 8px rise plus opacity; no replay on scroll back | 240ms ease-out |
| Button/press | Hover/press | Subtle fill/edge transition; press scale no less than .98 | 120–160ms |
| Popover/mobile menu | Open/close | Opacity and 8px vertical move | 160–200ms |
| Dialog/drawer | Open/close | Backdrop fade; panel 12px rise or short lateral slide | 180–240ms |
| Graph selection | Node/list selection | Highlight linked evidence and relationship without graph-wide animation | ≤180ms |
| Status update | Confirmed server result | Local highlight and screen-reader status text | ≤240ms |

Skeletons may use a restrained pulse only while loading; a long job uses explicit text and polling status. Do not use animated progress percentages unless measurable. Errors and unknown data appear immediately without celebratory motion. Never animate a destructive action as successful before the server confirms it.

For `prefers-reduced-motion: reduce`, remove entrance movement, stagger, parallax and decorative loops; retain instantaneous state changes and visible focus. CSS fallbacks must work without JS animation. Keep focus on the trigger when a popover closes; move focus into a dialog when opened and return it on close. Do not move content under an active keyboard focus target. Check 60fps on typical mobile hardware for the public hero and graph interactions; remove decoration before compromising navigation responsiveness.
