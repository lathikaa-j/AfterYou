# Product requirements

## Purpose and users

People accumulate accounts, permissions and data trails without a reliable view of where information may be held or what to do next. AfterYou helps a privacy-conscious person discover, understand, manage and reduce digital exposure. It is an evidence-driven, human-supervised, multi-agent platform; it never equates a signal with proven current retention. The product is for Rack It Up 2026, 11 December 2026 at 6 PM IST through 13 December 2026 at 6 PM IST.

Goals: explain why a service appears, show uncertainty, recommend proportionate actions from the user's preferences, require review before a request, and keep a traceable timeline. The 48-hour MVP must show one complete evidence → recommendation → approved request → response-tracking journey using clearly labelled synthetic data.

## Evidence language

| Classification | Meaning | Example |
|---|---|---|
| OBSERVED | A captured event or record, with source and time | A historical registration email or browser visit |
| DECLARED | A statement by a user or company | A privacy policy or company response |
| INFERRED | A reasoned possibility from evidence | A likely account relationship |
| UNKNOWN | Evidence cannot establish the claim | Whether a company currently retains data |

Store source references, explanation, observation/capture time and limitations where available. Historical registration does not prove a current account; a website visit does not prove current retention; a policy declaration does not verify actual company behavior; and missing evidence does not prove absence of data. An inference cannot be upgraded to an observation without new evidence. A company confirmation is a claim, not independently verified deletion. Never invent evidence, practices, destinations, retention periods or successful outcomes.

## Core journey

1. User enters through landing and authentication, then sees a dashboard with evidence and request counts.
2. User imports authorized email, browser, OAuth or manual evidence. Validation and provenance are visible. Discovery Agent deduplicates and links evidence to services and digital relationships; the footprint graph opens service details and distinguishes observed, inferred and unknown links. The exact contract relationship values are `ACCOUNT`, `GUEST`, `OAUTH`, `SUBSCRIPTION`, `UNKNOWN`; `GUEST` represents guest browsing.
3. Policy Intelligence Agent extracts attributed claims and limitations from a service policy. It does not assert that the policy describes actual current holdings.
4. User sets privacy preferences, including protected services and external AI consent. Privacy Decision Agent uses evidence, findings and preferences to produce explained, personalized recommendations. Relationship type matters; insufficient evidence can call for investigation or no action. Essential banking, healthcare, education and employment services require consequence explanations, not indiscriminate deletion advice.
5. User approves or rejects each recommendation. Approval prepares an appropriate request; rejection causes no external action.
6. User reviews and may edit the prepared request, then selects a supported execution or transparent user handoff channel. External submission occurs only after explicit approval and only where supported. Copying text, opening a verified request page or email composer, or guiding official settings does not establish submission. A handoff stays prepared until independently submitted.
7. Monitoring Agent previews and analyzes an imported company response, records excerpts, source and uncertainty, updates request status and timeline, and suggests follow-up where needed. It distinguishes acknowledgement, additional-information requests, partial resolution, company-confirmed resolution, rejection, ambiguity and follow-up need. These interpretations map to the existing contract statuses rather than introducing unsupported public status values. Elapsed time alone does not prove completion or rejection. The user can inspect request history and statistics.

## Scope

| Priority | Deliverable |
|---|---|
| P0 essential MVP | Auth and owner-scoped records; one evidence import; discovery and service view; grounded finding; preferences; recommendation; human approval/rejection; prepared request and safe handoff; response entry, analysis and timeline; synthetic end-to-end demo; core validation and cross-user tests |
| P1 important | Interactive footprint graph; broader import validation; policy URL retrieval with SSRF protection; supported external execution for an explicitly integrated channel; dashboard and request statistics; retry and failure states |
| P2 stretch | More import sources, richer follow-up automation, expanded policy comparison and graph exploration |

Out of scope: universal automated deletion, unauthorized account access, CAPTCHA or identity-check bypass, unsupported external execution, and claims of independently verified deletion without independent proof.

## Success and demo acceptance

- In a synthetic demo, one evidence item can be traced to a service, a grounded recommendation, an approved prepared request, and a labelled company response timeline without hidden manual state edits.
- Rejection causes no request or submission. An unapproved request cannot execute; repeated approval or execution does not duplicate the action.
- Every finding and response indicates provenance and uncertainty; all mock data and simulated actions are visibly labelled.
- Two test users cannot read or mutate each other's live data when persistence is introduced. Failed, empty and rate-limited states remain understandable.

Implementation and contract status live in [architecture](architecture.md) and [tasks](TASKS.md); exact shapes live in [API contract](api-contract.md).
