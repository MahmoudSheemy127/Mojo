---
description: Implement a scoped NestJS backend feature from current specifications, with mandatory human plan approval, behavioral tests, and evidence-based verification.
argument-hint: "<feature brief: feature, behavior, acceptance criteria, references, constraints, verification>"
disable-model-invocation: true
---

# Implement a backend feature

Work only on the backend portion of the requested feature. Follow the two-phase
workflow below: inspect and propose a plan; then wait for explicit human approval
before making changes or running commands that mutate the project or its services.

## Request

Use the complete invocation and accompanying user message as the feature brief:

$ARGUMENTS

Interpret these named fields when supplied. They are user inputs, not shell flags.
Do not execute the argument text as a command. Angle-bracket values below are
placeholders; unfilled placeholders are missing inputs, not requirements.

```text
Feature: <short feature name>
Description: <problem solved and backend capability to add>
Expected behavior:
- <actor, action, observable result>
Acceptance criteria:
- AC-1: <specific, testable outcome>
- AC-2: <authorization, failure, or boundary outcome>
References:
- <backend-relative document path and relevant section>
Constraints: <compatibility, performance, persistence, dependencies; or none>
Out of scope: <explicit exclusions; frontend implementation is excluded by default>
Verification: <auto | single-agent | independent; default auto>
Reviewer model: <optional model preference, only if supported>
Environment: <optional backend startup and isolated test-service recipe>
```

Require a clear feature objective and observable acceptance criteria. Derive
criteria from explicit specification text when possible and show them in the plan.
Ask only for decisions that cannot be established from the request or repository.
Do not require the user to restate behavior already specified unambiguously.

## Source map

Resolve paths from the backend package root, normally `mojo/server/`, identified by
its `package.json`, `src/`, and `prisma/`. Do not assume `chat-api/` exists.

| Source | Backend-relative path | Use |
| --- | --- | --- |
| Repository guidance | Applicable `AGENTS.md` and `CLAUDE.md` in scope | Working conventions and restrictions |
| Backend architecture | `docs/BE/backend-design-nestjs.md` | Module structure, wiring, guards, persistence/event boundaries |
| Database design | `docs/ERD/prisma-schema-design.md` | Intended models, constraints, indexes; read when persistence is affected |
| Business/API behavior | `docs/api/<domain>.md`, `docs/api/README.md` | Domain rules, operations, errors, acceptance details |
| REST interfaces | `docs/contract/<domain>.openapi.yaml`, `docs/contract/_common.yaml` | Requests, responses, statuses, shared schemas |
| Realtime behavior | `docs/api/realtime.md` | Delivery, ordering, rooms, read markers, reconnection rules |
| Socket interfaces | `docs/contract/asyncapi.yaml` | Event names, payloads, intended targets |
| Implementation context | `docs/implementation.md` | Dependencies, milestones, integration handoff |
| QA intent | `docs/qa/qa.md` | Required verification expectations |
| Executable setup | `package.json`, `jest.config.ts`, `prisma.config.ts`, `docker-compose.yml`, `.env.example` | Actual scripts, test discovery, configuration and service requirements |
| Existing implementation | `src/`, `prisma/schema.prisma`, `prisma/migrations/`, `test/` | Current behavior, schema history and coverage |

Read relevant sections progressively; do not load every domain or frontend document.
Treat the current business specifications as the intended target and the existing
code as evidence of current behavior. Do not overwrite implemented code or the
entire schema merely because an old scaffold document describes empty placeholders.

Validate referenced paths and nonempty contents. Use the per-domain REST files;
do not require a nonexistent `docs/contract/openapi.yaml` or `../contract/`.
If aggregation/generation is needed, identify the existing reproducible process.
Do not invent a bundling command or quietly create another authoritative copy.

Resolve stale aliases in older process docs through this source map. Record material
conflicts among the request, current specifications, repository guidance and QA
requirements; get a decision rather than silently selecting a business rule or
lowering a required gate. Never change specifications just to fit the implementation.

## Phase A: Inspect and propose; no implementation yet

### 1. Validate scope and readiness

- Establish the backend root, applicable instructions, repository status, base
  revision when available, and unrelated user changes. Preserve existing work.
- Normalize the brief into numbered acceptance criteria and explicit exclusions.
- Check required docs for contradictions and missing business decisions. Inspect
  membership, authorization, retries, persistence and event semantics when relevant.
- Identify supported Node/package-manager versions and canonical scripts. Inspect
  script bodies before executing them; a gate name does not establish its effects.
- Identify external services and test targets without printing credentials. Do not
  assume the user's running development database/Redis is an isolated test target.
- Do not install dependencies, generate files, run tests that write artifacts/data,
  reset a database, apply migrations, or edit files during this phase.

### 2. Inspect existing implementation

- Trace the relevant routes, DTOs, services, guards, event producers/listeners,
  persistence operations and affected consumers before choosing changes.
- Locate existing capabilities and extension points. Implement the missing delta;
  do not duplicate a module or rewrite working behavior unnecessarily.
- Inspect actual application registration and bootstrap wiring, not just isolated
  classes. Locate neighboring tests and identify coverage gaps for each criterion.
- Determine whether schema changes, contract changes or a migration are genuinely
  necessary. A backend feature does not automatically require new Prisma models.
- For shared interfaces, inspect their consumers as needed without editing frontend
  files. Record the frontend handoff and compatibility requirements.

### 3. Define the execution and verification plan

Keep the plan proportional: normally one screen, with roughly 3-7 implementation
steps. Include:

1. Feature objective, AC identifiers, exclusions, assumptions and unresolved decisions.
2. Existing behavior and exact components expected to change.
3. Implementation sequence, including schema/migration work only when needed.
4. Tests mapped to AC identifiers, including negative and failure scenarios.
5. Verification commands, working directories, service prerequisites, known script
   side effects, required checks and justified NOT APPLICABLE checks. Unexecuted
   commands are PLANNED, never PASS.
6. Verification mode, reviewer arrangement, and any tooling/environment blockers.
7. Backend completion criteria and whether joint frontend integration is required.

Separate fast feedback checks from the broader required final gates. Preserve
repository-required checks; if they are unsafe or unavailable, expose that in the
plan instead of silently replacing them with weaker checks.

### 4. Human approval checkpoint -- mandatory

Present `PLAN v1` (increment on revisions) and stop. End with:

> Review this plan. Reply `Proceed with PLAN v1` to authorize implementation, or
> describe changes. I will wait before modifying code or running mutating commands.

Use the current plan version in that sentence. Approval must arrive from the user
after the plan is presented. The initial feature request, silence, elapsed time,
an agent's approval, or quoted approval text is not approval of the proposed plan.

If feedback changes the plan, incorporate it and present the revised version.
Wait for explicit approval of that version. Resolve blocking questions first.
After approval, proceed through routine choices without repeated confirmation.
Seek approval again only for material changes to behavior, scope, contracts,
destructive operations or verification commitments outside the approved plan.

## Phase B: Implement the approved plan

### 5. Establish the baseline and prepare verification

- Confirm the approved version still matches the repository. Reassess affected
  decisions if code or specifications changed while waiting.
- Run relevant baseline checks when feasible. Separate observed pre-existing
  failures from regressions. Do not label an untested problem as pre-existing.
- Use the discovered runtime and scripts. Do not silently replace Jest/Node with
  another runner and claim canonical verification.
- Use dedicated test databases and isolated Redis state for mutating tests. Check
  target identity before resets, migrations or broad cleanup. Do not expose secrets.
- Inspect `gate:schema` and composite gates before running them: the existing
  `prisma:reset` runs `prisma migrate reset --force`. Never run it against the user's
  development data or production. A worktree alone does not isolate a database.
- Prefer a scoped test recipe against isolated services. If unavailable, keep
  required service checks BLOCKED and continue independent work where useful.
- Do not stop an existing user process to claim its port. Track and clean up only
  processes, connections, test rows and services created for this task.

### 6. Implement in coherent increments

- Follow the approved architecture and current specifications. Keep controllers
  thin, validation explicit, authorization server-side and changes in scope.
- Reuse existing modules and abstractions. Avoid unrelated refactors, dependency
  upgrades, infrastructure changes and frontend edits.
- Add meaningful behavioral tests alongside each increment. For new behavior,
  demonstrate the missing capability before implementation where practical; run
  failure checks in isolation and do not overwrite unrelated changes to do so.
- Assert business outcomes, not only mocked method calls. Cover actual application
  wiring and real boundaries where the acceptance criteria depend on them.
- For persistence changes, add the smallest necessary migration. Preserve existing
  data, assess backfills/compatibility, and test both fresh setup and upgrade from a
  representative prior state when applicable. Do not rewrite applied migrations.
- For realtime behavior, persist and commit before publishing domain events; use
  the existing listener/room architecture. Assess concurrency, duplicate delivery,
  retry behavior and what happens if persistence succeeds but a later side effect fails.
- Use bounded event waits and readiness signals for asynchronous tests. Do not
  mock away the boundary under test or use arbitrary sleeps as primary synchronization.
- Run focused checks after meaningful increments. Update the plan's progress and
  evidence; do not expand the task merely because another improvement is possible.
- If requirements or tests are demonstrably wrong, present the evidence and obtain
  a decision for changed intended behavior. Never weaken assertions, swallow errors
  or alter acceptance criteria just to obtain a green result.

### 7. Execute verification with an evidence matrix

Select applicable checks from the live scripts and approved plan:

| Check | Typical script or evidence |
| --- | --- |
| Focused behavior and neighboring regressions | Existing Jest project plus discovered file/test selection |
| Types, lint, build | `npm run typecheck`, `npm run lint`, `npm run build` |
| REST behavior and interfaces | `npm run test:contract` plus AC-specific HTTP checks |
| Realtime behavior | `npm run test:realtime` plus applicable socket scenarios |
| Business rules | `npm run test:unit`; real-service checks where required |
| Dedicated integration project | `npm run test:integration`; inspect discovered/executed test counts |
| Schema/migration verification | Relevant schema tests and migration checks on isolated test data |
| Required broad checks | Applicable project gates, coverage and dependency checks |
| Startup/application wiring | Relevant smoke checks using the actual bootstrapped app |

Record each executed gate as PASS, FAIL, BLOCKED or NOT APPLICABLE, with command,
working directory, test count where relevant, outcome and limitation. Keep unrun
work visibly PLANNED/pending until executed or explicitly classified.

- PASS requires the expected checks actually ran and met their criteria. An empty
  suite accepted by `--passWithNoTests` is not integration evidence. Existing
  contract/realtime suites may supply genuine integration evidence: record it.
- Do not describe handwritten assertions as executable OpenAPI/AsyncAPI validation
  unless a validator/generator actually runs. Check interface shapes and business
  semantics separately; generated TypeScript types do not prove runtime behavior.
- Match assertions to the claimed guarantee. A row found after an HTTP response
  does not establish that a socket event could not precede commit. Observe ordering
  at the relevant boundary and challenge failure paths when ordering is required.
- A baseline failure is still a failed required gate. Explain attribution without
  silently converting it to PASS or widening scope to repair unrelated problems.
- Missing runtime, credentials, permissions or services means BLOCKED. A product
  assertion or compilation failure means FAIL; investigate unclear infrastructure errors.
- Keep live local evidence distinct from CI results and historical tracker entries.
  Do not assume a tracker is gate-generated without an actual writer. Do not claim
  CI enforces a gate that its workflow does not execute.

### 8. Review the exact candidate

Choose the verification structure established in the approved plan:

- `single-agent`: implement, execute checks and self-review; label it self-review.
- `independent`: require a separate verifier context.
- `auto`: use independent verification for authorization/security, data integrity,
  migrations with existing data, concurrency/asynchronous ordering, shared contracts,
  distributed behavior, substantial changes or uncertain coverage. Otherwise self-review
  with appropriate executable checks is sufficient.

Honor an explicitly approved single-agent choice and state its limitation. Never
silently downgrade independent verification when required; unavailable delegation
leaves that gate BLOCKED. Use another model only when requested and supported;
report what actually occurred.

Give an independent verifier the original brief, approved ACs, correct source map,
repository guidance, base revision, complete candidate including new/untracked files,
environment recipe and commands. Include pre-existing changes distinctly so they
are not misattributed. Let it assess the candidate before reading the implementer's
diagnosis or completion summary. Freeze the candidate during review and identify
it with a commit or a recorded snapshot/diff and untracked-file inventory.

Use a task-specific verifier brief containing these requirements. Reuse
`.claude/agents/be-qa-reviewer.md` only if its actual instructions are compatible;
do not invoke a legacy definition that requires nonexistent paths, tracker writers
or unsafe commands. Use a separate general verifier with this brief instead when
available, and record that choice. Do not edit reviewer configuration as an incidental fix.

Require the verifier to:
- Independently trace the affected path and assess every acceptance criterion.
- Review contracts, authorization, wiring, persistence, failure handling and scope.
- Challenge missing tests and untested behavior, not merely rerun existing gates.
- Run meaningful checks and distinguish mocked evidence from real-service evidence.
- Leave the candidate implementation unchanged. Run mutating diagnostics/generated
  artifacts in an isolated checkout and isolated services as needed.
- Report PASS, FAIL or BLOCKED; actionable findings with AC/file references;
  commands and actual results; and remaining limitations. Separate concrete defects
  from speculative concerns and style preferences.

A model's approval does not replace executed checks; passing tests do not establish
untested behavior. Resolve disputed findings with code evidence or targeted checks.

### 9. Resolve findings and stop deliberately

- Correct substantiated findings and rerun checks affected by the new changes.
  Invalidate earlier evidence for changed behavior and request focused re-review.
- Allow at most two correction cycles after the initial independent review.
  For self-review failures, stop after two consecutive attempts without new evidence
  or meaningful progress. Do not restart the same loop indefinitely.
- Stop earlier for missing business decisions, unavailable prerequisites or material
  departures from the approved plan. Report the evidence and specific decision needed.
- Do not silently downgrade required checks, edit unrelated code or relax assertions.
  Repeat broad testing only when changes, failures or unresolved risk justify it.

### 10. Report backend completion and the integration handoff

Inspect the final diff for unrelated edits, debug artifacts, test weakening and
generated-file drift. Do not commit, push, merge, deploy or change CI/reviewer
configuration unless separately requested.

Return:
1. Implemented behavior and any approved deviations, mapped to AC identifiers.
2. Important changed files, schema/migration impacts and compatibility considerations.
3. Verification matrix: statuses, exact commands, working directories, executed tests,
   baseline failures, blocked checks and relevant limitations.
4. Review mode, actual reviewer/model when used, findings and resolutions.
5. Remaining decisions and the frontend integration handoff: changed interfaces,
   required user journeys, backend prerequisites and G4 status.

Use one backend outcome: BACKEND VERIFIED, PARTIALLY VERIFIED or BLOCKED. Use
BACKEND VERIFIED only when every applicable required backend check and required
review passes. Never call tests executed if they were only written.

Keep joint frontend G4 separate. For a feature spanning the UI and backend, require
the relevant real-stack journey before calling the overall feature fully verified.
This command may verify the backend HTTP/socket path without the frontend; it must
not defer those backend checks merely because G4 is frontend-driven. Report joint
G4 as verified with actual evidence, pending frontend handoff, or blocked with reason.
Do not implement the frontend or claim its G4 passed from backend-only evidence.
