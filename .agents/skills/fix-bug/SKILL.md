---
name: fix-bug
description: Investigate and fix software defects, regressions, runtime errors, and incorrect behavior using evidence, meaningful regression tests, automated checks, and independent agent verification. Use when asked to diagnose a bug, validate a suspected cause, or implement and verify a correction.
---

# Fix a bug

Carry the task through investigation, implementation, and verification
unless the user requests diagnosis only.

Scale effort to the defect's complexity and consequences. Preserve
unrelated work and follow applicable repository instructions.

## 1. Establish context and scope

- Read applicable AGENTS.md files and relevant project documentation.
- Inspect repository status and identify existing user changes.
- Identify supported runtimes, package managers, canonical check
  commands, and required external services.
- Separate reported symptoms, observed facts, and hypotheses.
- Extract observable acceptance criteria from the request.
- Ask only for missing information that blocks useful progress.
- Continue through routine implementation choices without requesting
  approval at every stage.

## 2. Select the execution structure

Act as coordinator and maintain:
- Acceptance criteria.
- The candidate patch being evaluated.
- Required verification gates.
- Unresolved findings and blocked checks.

For a small, isolated defect, perform implementation and self-review
with appropriate automated checks.

Use a separate verifier for defects involving:
- Concurrency, asynchronous ordering, or distributed systems.
- Authorization, security, or data integrity.
- Shared contracts or multiple component boundaries.
- Substantial changes or uncertain regression coverage.

Always use independent verification when explicitly requested.

The coordinator may also be the implementer. Keep verification in a
separate agent context.

Use a different verifier model when requested and supported.
Do not claim a model switch or delegation occurred unless it did.

If delegation is unavailable, continue useful work and explicitly
report that independent verification was not performed.

## 3. Investigate before production edits

- Reproduce the reported behavior.
- Trace the relevant execution path across component boundaries.
- Validate the user's suspected cause independently.
- Identify the violated behavior or invariant.
- Locate definitions, producers, consumers, and tests before changing
  a shared contract.
- Use targeted diagnostics to distinguish competing explanations.
- For timing bugs, inspect readiness, event ordering, concurrent
  operations, reconnection, timeouts, and partial failures.
- State a concise diagnosis supported by code or runtime evidence.

If reproduction is blocked, distinguish a probable diagnosis from a
confirmed cause. Do not present static inspection as a live reproduction.

After an unsuccessful attempt, update the hypothesis from new evidence
before making another change.

## 4. Define the verification gates

Before production edits, identify the checks needed to establish:
- The original failure is corrected.
- Relevant existing behavior remains intact.
- Changed boundaries and failure paths behave correctly.

Choose checks appropriate to the patch:
- Focused regression.
- Affected neighboring tests.
- Typecheck, lint, and build where applicable.
- Integration or end-to-end checks for relevant boundaries.
- Independent review when required by Section 2.

Record the required commands and working directories using repository
scripts where available. Do not invent commands or silently omit
required repository checks.

Use PASS, FAIL, BLOCKED, or NOT APPLICABLE for each gate.
Justify exclusions and distinguish baseline failures from regressions.

A model's approval does not replace executable checks.
Passing checks do not replace review of untested behavior.

## 5. Capture the regression

For nontrivial behavioral defects:
- Add a focused test expressing the expected behavior.
- Run it against the unfixed implementation.
- Confirm it fails because of the reported defect, rather than
  incorrect setup or an unrelated error.
- Preserve the test for verification after the fix.

Prefer behavioral assertions over internal implementation assertions.
Exercise the actual application wiring when that wiring is relevant.
Do not mock away the mechanism suspected of causing the failure.

For asynchronous tests:
- Use explicit readiness signals and bounded event waits.
- Avoid arbitrary sleeps as the primary synchronization mechanism.
- Clean up sockets, processes, timers, and test data.

If an automated regression is impractical, explain why and capture
the strongest repeatable alternative.

Never overwrite unrelated changes to demonstrate pre-fix failure.
Use an isolated checkout or another non-destructive approach.

## 6. Implement the correction

- Apply the smallest coherent fix for the established cause.
- Follow existing architecture and conventions.
- Explain necessary expansion into additional components.
- Avoid unrelated refactoring, dependency upgrades, or infrastructure.
- Preserve authorization, compatibility, and data consistency.
- Assess failure and retry behavior when introducing waits, retries,
  transactions, locks, or cross-service coordination.
- Consider what happens if persistence succeeds but a later step fails.
- Do not weaken tests, suppress errors, or change acceptance criteria
  merely to obtain passing results.

Run the focused regression and relevant checks before handing the
candidate to the verifier.

## 7. Perform independent verification

Give the verifier:
- The original bug report and acceptance criteria.
- Applicable repository instructions.
- The base revision and exact candidate patch, including new files.
- Relevant environment constraints and available check commands.

Ask the verifier to establish its own assessment before consulting the
implementer's diagnosis or completion summary.

Use a separate checkout or worktree when checks or diagnostic tests
could mutate files. Do not review a moving candidate.

The verifier must:
- Independently inspect the relevant execution path.
- Assess whether the patch addresses the cause.
- Check whether the regression detects the original defect.
- Inspect actual application wiring and affected contracts.
- Challenge boundary cases, failure handling, and authorization
  where relevant.
- Run meaningful checks and inspect their actual results.
- Distinguish mocked evidence from real integration evidence.
- Identify unnecessary scope or newly introduced failure modes.

Do not allow the verifier to edit the candidate implementation.
Allow isolated diagnostic tests and return actionable findings.

Require a verifier report containing:
- PASS, FAIL, or BLOCKED.
- Findings tied to acceptance criteria or concrete risks.
- File locations and reproduction evidence where available.
- Checks executed and their outcomes.
- Remaining limitations.

Do not treat speculative concerns or style preferences as proven bugs.
Do not treat agent agreement as proof of correctness.

## 8. Resolve findings and enforce gates

Return substantiated findings to the implementer for correction.

If a finding is disputed, resolve it through code evidence, a targeted
test, or reproduction. Record any unresolved uncertainty.

After corrections:
- Rerun affected automated gates.
- Request focused re-review.
- Invalidate prior evidence for behavior affected by the new changes.

Allow at most two correction cycles after the initial independent
review. If blocking issues remain, report the unresolved evidence
and decision needed instead of looping indefinitely.

Expand or repeat testing only when changes, failures, or unresolved
risk justify it.

Never silently downgrade a required gate.
Report unavailable services or tooling as BLOCKED.
Do not declare the task fully verified while required gates fail
or remain blocked.

## 9. Review and report

Inspect the final diff for unintended changes, debug artifacts,
test weakening, and unrelated modifications.

Report:
- Root cause and supporting evidence.
- What changed and why.
- Regression result before and after the fix.
- Verification gate statuses.
- Commands executed, working directories, and outcomes.
- Independent review findings and their resolution.
- Any remaining risks, baseline failures, or blocked checks.

Use "verified" only for behavior demonstrated by executed checks.
Distinguish tests written from tests executed.
Distinguish self-review from independent verification.
State clearly whether the result is fully verified, partially
verified, or blocked.