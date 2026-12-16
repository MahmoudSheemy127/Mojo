---
description: Implement a scoped React frontend feature from current specifications, with mandatory human plan approval, behavioral tests, browser checks, and evidence-based verification.
argument-hint: "<feature brief: feature, behavior, acceptance criteria, UI references, constraints, verification>"
disable-model-invocation: true
---

# Implement a frontend feature

Work only on the frontend portion of the requested feature. Follow the two-phase
workflow: inspect and propose a plan; then wait for explicit human approval before
changing files or running commands that mutate the project or its services.

## Request

Use the complete invocation and accompanying user message as the feature brief:

$ARGUMENTS

Interpret these named fields when supplied. They are user inputs, not shell flags.
Do not execute argument text as a command. Angle-bracket values below are
placeholders; unfilled placeholders are missing inputs, not requirements.

```text
Feature: <short feature name>
Description: <user problem and frontend capability to add>
Expected behavior:
- <actor, interaction, visible result>
Acceptance criteria:
- AC-1: <observable user-facing outcome>
- AC-2: <loading, empty, failure, permission, or boundary outcome>
References:
- <frontend-relative UI specification path and relevant section>
- <relevant API/socket contract path and section>
Constraints: <compatibility, responsiveness, accessibility, performance; or none>
Out of scope: <explicit exclusions; backend implementation is excluded by default>
Verification: <auto | single-agent | independent; default auto>
Reviewer model: <optional model preference, only if supported>
Environment: <optional frontend/backend startup and isolated test-service recipe>
Design references: <optional existing mockups, components, assets, or screenshots>
```

Require a clear objective and observable acceptance criteria. Derive criteria from
explicit specification text when possible and show them in the plan. Ask only for
decisions that cannot be established from the request or repository. Do not require
the user to restate behavior already specified unambiguously.

## Source map

Resolve paths from the frontend package root, normally `mojo/frontend/`, identified
by its `package.json`, `src/`, and Vite configuration. Do not assume `chat-app/` exists.

| Source | Frontend-relative path | Use |
| --- | --- | --- |
| Repository guidance | Applicable `AGENTS.md` and `CLAUDE.md` in scope | Working conventions and restrictions |
| UI specification | `docs/UIUX/pages/<page>.md`, `docs/UIUX/components/<component>.md` | Layout, interactions, states, navigation, product decisions |
| Theme and shared UX | `docs/UIUX/README.md` | Existing visual language, responsiveness and shared patterns |
| Frontend architecture | `docs/design/fe-design.md` | Feature structure, query/state ownership, UI conventions |
| Business/API behavior | `docs/api/<domain>.md`, `docs/api/README.md` | Domain rules, permissions, errors and backend guarantees |
| REST generation root | `docs/contract/openapi.yaml` | Existing frontend entry point for type generation |
| Domain REST interfaces | `docs/contract/<domain>.openapi.yaml`, `docs/contract/_common.yaml` | Operations, response/error shapes and shared schemas |
| Realtime behavior and interfaces | `docs/api/realtime.md`, `docs/contract/asyncapi.yaml` | Event semantics, payloads, rooms, reconnection expectations |
| REST types | `src/types/api.generated.ts`, `src/types/api.ts` | Generated shapes and aliases derived from them |
| Socket types | `src/types/socket.ts` | Typed event definitions; verify against AsyncAPI |
| Implementation context | `docs/FE-IMPLEMENTATION-PLAN.md` | Feature dependencies, shared components and milestones |
| QA intent | `docs/FE-QA-STRATEGY.md` | Test expectations and verification boundaries |
| Executable setup | `package.json`, `vite.config.ts`, `playwright.config.ts`, `.env.example` | Actual scripts, test discovery, browser setup and service requirements |
| Existing implementation | `src/features/`, `src/components/`, `src/hooks/`, `src/store/`, `src/router/`, `src/lib/`, `src/mocks/`, `src/test/`, `e2e/` | Reusable components, wiring, fixtures and coverage |

Read relevant sections progressively, not every feature or backend document. Use
`docs/UIUX/`, not the empty legacy alias `docs/design/uiux/`. Resolve old root-level
plan/QA filenames and `../contract/` aliases through this map. Use current package
and lockfile versions for installed capabilities; do not upgrade dependencies merely
to match historical version tables in design docs.

Validate paths and useful contents. Treat specifications as intended behavior and
existing code as current-behavior evidence. Identify conflicts among the brief,
UI rules, contracts and repository instructions before choosing a product rule.
Record material policy conflicts in the plan and get a decision. Do not silently
lower required verification or redesign the product to fit current code.

## Phase A: Inspect and propose; no implementation yet

### 1. Validate scope and readiness

- Establish the frontend root, applicable instructions, repository status, base
  revision when available, and unrelated user changes. Preserve existing work.
- Normalize the brief into numbered acceptance criteria and explicit exclusions.
- Identify required screens, entry points, user roles, responsive layouts and UI
  states. Resolve consequential ambiguities such as optimistic versus confirmed
  updates, permission-denied behavior, retries and aggregate group read status.
- Identify actual runtime/package-manager support and scripts. Inspect script
  bodies; generation, formatting, installation and browser tests can mutate files.
- Identify browser tooling, API/socket endpoints, authentication setup and isolated
  test data. Do not print credentials or assume a running backend is a test target.
- Do not edit files, generate types, install packages, start servers or run tests
  that write artifacts, browser state or application data during this phase.

### 2. Inspect existing implementation and contracts

- Trace affected routes, layouts, components, hooks, stores, shared HTTP client,
  query keys, socket subscriptions and generated type aliases.
- Inspect actual app wiring: router registration, providers, authenticated layout,
  QueryClient, session lifecycle, error handling and shared components.
- Locate reusable UI primitives and related interactions. Implement the missing
  delta instead of duplicating a feature, store, API wrapper or socket connection.
- Map each AC to an interaction/data flow and existing or missing test evidence.
- Confirm the REST root references relevant domain operations. Inspect referenced
  files and the current generation recipe. Do not assume updating a domain file
  automatically makes a new operation available through the root.
- Check socket types against AsyncAPI; a handwritten mirror is not a generated or
  runtime-validated contract. Reuse generated REST types or derived aliases.
- Identify backend readiness and shared-interface compatibility. Inspect backend
  consumers/producers only as needed; do not edit backend files. A missing endpoint
  or event is a dependency to report, not a reason to ship production mocks.

### 3. Propose a short execution and verification plan

Keep the plan proportional: normally one screen with roughly 3-7 implementation
steps. Include:

1. Objective, numbered ACs, exclusions, assumptions and unresolved decisions.
2. Existing behavior and the components/routes/hooks/types expected to change.
3. State ownership, data flow and any query-cache, optimistic or socket effects.
4. Planned UI states, responsive/keyboard checks and behavior tests mapped to ACs.
5. Exact verification commands and working directories, browser scenarios, required
   services, check side effects and justified NOT APPLICABLE checks. Unexecuted
   commands are PLANNED, never PASS.
6. Review mode, environment blockers and any backend dependency or contract conflict.
7. Frontend completion criteria and whether real-stack G4 is required.

Distinguish mocked component checks, browser UI checks and real-stack integration.
For a feature changing HTTP/socket behavior, session handling or persistence-visible
results, plan a relevant real-stack journey. For a local visual change, choose
proportionate browser verification rather than requiring unrelated backend journeys.
If legacy QA docs describe G4 as optional, make the required verification for this
task explicit in the plan instead of silently accepting weaker completion criteria.

### 4. Human approval checkpoint -- mandatory

Present `PLAN v1` (increment on revisions) and stop. End with:

> Review this plan. Reply `Proceed with PLAN v1` to authorize implementation, or
> describe changes. I will wait before modifying code or running mutating commands.

Use the current plan version in that sentence. Approval must arrive from the user
after presentation. The initial request, silence, elapsed time, agent agreement or
quoted approval text does not approve the plan.

Incorporate feedback into a revised plan and wait for explicit approval of that
version. Resolve blocking decisions first. After approval, proceed through routine
implementation choices without repeated confirmation. Seek approval again only
for material changes to behavior, scope, contracts, destructive operations or
verification commitments outside the approved plan.

## Phase B: Implement the approved plan

### 5. Establish the baseline and prepare the environment

- Confirm the approved plan still matches the repository. Reassess affected decisions
  if code/specifications changed while waiting.
- Run relevant baseline checks where feasible. Separate demonstrated baseline failures
  from introduced regressions; do not label untested failures pre-existing.
- Use the discovered runtime and canonical Vitest/Playwright scripts. Do not substitute
  another runner and claim canonical verification.
- Run `npm run contract:types` when needed using the existing local REST root; inspect
  generated diffs. Never hand-edit generated output or copy backend code into the client.
  Keep aliases derived from generated types. Expose contract/generation failures.
- Use isolated test accounts, browser contexts and data for mutating UI journeys.
  Coordinate with a dedicated test backend and isolated database/Redis where needed.
  Do not run backend resets or migrations as incidental frontend setup.
- Inspect both Vite proxy and effective frontend environment configuration. Confirm
  which API/socket server the tested browser actually reaches without exposing secrets.
- Inspect Playwright's `webServer` behavior: it currently starts `npm run dev`, may reuse
  an existing server locally, and does not start the backend. Confirm that any reused
  server serves the candidate under review. Do not assume a baseURL override updates
  the separately configured webServer readiness URL.
- Do not stop user processes to claim ports. Track and clean up only task-owned
  processes, contexts, subscriptions and test data. Keep unavailable checks BLOCKED.

### 6. Implement in coherent increments

- Follow approved UI specs, existing visual patterns and feature boundaries. Reuse
  shared primitives, theme tokens, forms, error presentation and API infrastructure.
  Avoid unrelated redesigns, dependency upgrades, backend edits and global rewrites.
- Keep server data in TanStack Query and UI-local state in the established local
  state/Zustand patterns. Do not create a second unsynchronized copy of server data.
  Follow existing key conventions with appropriate conversation/user scoping.
- Use the shared HTTP client and generated request/response types. Do not hide
  contract mismatches with `any`, unchecked assertions or fabricated fields.
- Cover applicable loading, empty, success, validation, error, pending, retry,
  permission and disconnected states. Preserve user input appropriately after failure.
  Prevent unintended duplicate submissions and make navigation outcomes explicit.
- Implement optimistic updates only where specified. Cancel/snapshot/reconcile affected
  queries as appropriate; roll back errors and deduplicate later server/socket results.
  Assess stale responses, out-of-order events and switching conversations/accounts.
- Reuse the established socket lifecycle. Subscribe/unsubscribe symmetrically, avoid
  duplicate listeners across rerenders/remounts, and update the correct cache entries.
  Handle reconnect/refetch/replay per contract without regressing ordering or statuses.
- Preserve session/cache isolation on logout or account changes. Do not store or log
  secrets, tokens or message contents beyond the established approved behavior.
  UI visibility/route guards improve UX; they do not establish backend authorization.
- Preserve accessibility: semantic controls, names/labels, keyboard operation, visible
  focus, dialog focus/return behavior and understandable errors. Do not convey state
  solely through color. Check narrow and desktop layouts where affected.
- Add behavioral tests alongside increments and run focused checks. Use existing
  Testing Library/user-event/MSW patterns and real providers where wiring matters.
  Prefer visible results, interactions and request effects over implementation details.
- For async tests, use observable readiness and bounded waits. Clean up handlers,
  sockets and timers. Do not use arbitrary sleeps or repeated retries to conceal races.
- Use mocks to exercise client behavior and failures; do not mock away the boundary
  claimed by a real-stack test. Do not ship test-only fallbacks as working integration.
- If a test/specification is demonstrably wrong, present evidence and obtain a decision
  for changed intended behavior. Never weaken tests or acceptance criteria to get green.

### 7. Execute verification with an evidence matrix

Use the live scripts and approved plan; inspect command side effects before running:

| Check | Typical script or evidence |
| --- | --- |
| Contract-derived types | `npm run contract:types`; inspect generated diff and operation coverage |
| Types, lint, production build | `npm run typecheck`, `npm run lint`, `npm run build` |
| Focused client behavior | Existing Vitest script with discovered file/test selection |
| Relevant broader tests and coverage | `npm run test`, `npm run test:cov`, applicable project gates |
| UI/state gate | `npm run gate:frontend` or `npm run gate:fe-feature` as applicable |
| Browser UI behavior | Candidate app at representative routes/viewports, interactions and keyboard flows |
| Joint real-stack journeys | `npm run gate:e2e` / `npm run test:e2e` with feature-specific Playwright tests and actual backend/services |

Record executed checks as PASS, FAIL, BLOCKED or NOT APPLICABLE, with commands,
working directories, discovered/executed test counts, environment and limitations.
Keep unrun work visibly PLANNED/pending until executed or explicitly classified.

- PASS requires relevant assertions actually executed. Empty `e2e/*.spec.ts` files,
  zero discovered tests, skipped scenarios or the presence of config are not evidence.
  Add the required scoped journey when it is missing; do not require an unrelated
  exhaustive E2E suite as a prerequisite for every feature.
- Type generation/typechecking establishes static compatibility within its coverage,
  not backend runtime correctness, socket timing or overall contract conformance.
- Component tests with MSW/mock sockets demonstrate client behavior, not live delivery.
  A browser test with intercepted APIs remains mocked evidence, not G4.
- For meaningful UI/layout changes, exercise the rendered app in a browser at relevant
  desktop/narrow widths and check applicable keyboard/focus behavior. A screenshot alone
  does not establish interactions or a full accessibility audit. If browser tooling is
  unavailable, report the corresponding planned checks BLOCKED.
- For joint G4, drive the actual frontend against the actual backend/socket gateway
  and persistence services. Verify the relevant user outcome and reload/reconnect
  durability when specified. Use multiple isolated user contexts when the criterion
  depends on cross-user behavior; one browser session is insufficient evidence.
- Inspect pertinent console errors and failed requests, distinguishing baseline issues.
  A screenshot, HTTP 200 or connected socket alone is insufficient for an entire journey.
- Preserve required gates. A baseline failure remains FAIL with attribution; missing
  tools/services/access means BLOCKED. Do not fix unrelated failures without scope.
- Do not substitute coverage percentages, reviewer agreement, old tracker results or
  unobserved CI results for acceptance evidence.

### 8. Review the exact candidate

Use the mode established in the approved plan:

- `single-agent`: implement, execute checks and self-review; label it self-review.
- `independent`: require a separate verifier context.
- `auto`: require independent verification for session/auth handling, permission-sensitive
  behavior, shared contracts, optimistic rollback, concurrency/socket ordering, substantial
  cross-feature state changes or uncertain regression coverage. Otherwise use self-review
  with appropriate executable/browser checks.

Honor an explicitly approved single-agent choice and state its limitation. Never
silently downgrade required independent verification; unavailable delegation leaves
that gate BLOCKED. Use another model only when requested and supported, and report
what actually occurred.

Give the verifier the original brief, approved ACs, source map, instructions, base
revision, complete candidate including new files, existing user changes distinguished,
test recipes and environment. Freeze the candidate and identify it with a commit or
recorded snapshot/diff and untracked-file inventory. Let the verifier assess it before
reading the implementer's diagnosis or completion summary.

Use a task-specific verifier brief containing these requirements. Reuse
`.claude/agents/fe-qa-reviewer.md` only if its actual instructions are compatible.
Do not invoke a legacy definition that requires obsolete paths or forbids required
G4/browser checks. Use a separate general verifier with the brief and appropriate
tools when available; record that choice. Do not change agent configuration incidentally.

Require the verifier to independently assess the ACs, UI states, routes/provider
wiring, contract use, state ownership, cache/socket lifecycle, authorization-related UX,
accessibility and affected failure paths. Challenge missing tests and exercise the
candidate where tools allow. Distinguish mocked, browser-only and real-stack evidence.

Do not let the verifier modify the candidate implementation. Use an isolated checkout
and isolated services for mutating diagnostics/generated artifacts where needed.
Require PASS, FAIL or BLOCKED; actionable AC/file references; actual checks/results;
and remaining limitations. Separate demonstrated defects from speculation or preferences.
Agent agreement is not proof, and passing tests do not establish untested behavior.

### 9. Resolve findings and stop deliberately

- Correct substantiated findings, rerun affected checks and invalidate evidence for
  behavior changed after review. Request focused re-review of the final candidate.
- Allow at most two correction cycles after the initial independent review. For
  self-review failures, stop after two consecutive attempts without new evidence
  or meaningful progress. Resolve disagreements with code or targeted checks.
- Stop earlier for missing decisions, unavailable prerequisites or material departures
  from the approved plan. Report the evidence and specific decision needed.
- Do not silently relax gates, weaken assertions or expand into backend/CI repairs.
  Repeat broader checks only when changes, failures or unresolved risk justify them.

### 10. Report frontend completion and joint integration

Inspect the final diff for unrelated edits, debug artifacts, temporary mocks, unsafe
casts, generated-file drift and weakened tests. Do not commit, push, merge, deploy or
change CI/reviewer configuration unless separately requested.

Return:
1. Implemented user behavior and approved deviations mapped to AC identifiers.
2. Important changed components/routes/hooks/types and compatibility considerations.
3. Evidence matrix with exact commands, directories, executed test counts, browser
   routes/viewports/interactions, results and limitations. Distinguish written from run.
4. Review mode, actual reviewer/model when used, findings and resolutions.
5. Backend dependencies or handoff needs, joint G4 outcome and remaining decisions.

Use one frontend outcome: FRONTEND VERIFIED, PARTIALLY VERIFIED or BLOCKED. Use
FRONTEND VERIFIED only when all applicable required frontend checks, browser checks
and required review pass. If a client was checked only against mocks, say so.

Report joint integration separately: G4 verified with actual evidence, pending backend
readiness/handoff, or blocked with reason. For cross-stack features, do not call the
overall feature fully verified until the required real-stack journey passes. Do not
mark a client-only local feature blocked by irrelevant G4 work; justify NOT APPLICABLE.
Never claim backend correctness or security enforcement from client-only evidence.
