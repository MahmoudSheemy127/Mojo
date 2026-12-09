# Fix a project bug

Use the fix-bug skill to resolve the supplied bug report.

## Execution options

- Verification: single-agent
- Implementation: enabled
- Regression coverage: required for behavioral changes
- Automated checks: run those relevant to the change

## Instructions

Read the supplied bug report and follow the fix-bug workflow.

For single-agent verification:
- Skip independent verifier delegation, overriding the skill's
  automatic delegation criteria.
- Perform self-review and relevant automated checks.
- Report that independent verification was intentionally skipped.

Continue through investigation, implementation, and verification.
Ask only for missing information that blocks progress.

Report the root cause, changes, checks executed, and limitations.