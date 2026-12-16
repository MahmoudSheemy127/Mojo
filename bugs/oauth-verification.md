# OAuth fix verification

Base revision: `fd64a3d6d6661ce5b804671ad428023f706a0b47`.

## Scope and diagnosis

The observed OAuth behavior and expected behavior in `oauth.md` define this
fix. Its chat read-receipt acceptance criterion is unrelated to OAuth.

The backend set a refresh cookie, but the frontend had no callback route to
exchange it and establish authentication. HEAD redirected to the nonexistent
`/auth/callback`; the existing working-tree change redirected to protected
`/c`, where an unauthenticated session immediately returned to login.

The correction redirects to public `/oauth`. Its route loader clears the
previous session and query cache, posts to `/api/auth/refresh` with credentials,
loads `/api/users/me` using the returned access token, stores the user and token,
then replaces the location with `/c`. Failures clear authentication and replace
the location with `/login?error=oauth_failed`. Tokens remain out of redirect URLs.
The loader runs outside React StrictMode effect replay and passes its cancellation
signal to both requests.

A refresh 401 previously recursively triggered another refresh. Refresh requests
now bypass that retry. The OAuth profile fetch also opts out of transparent
refresh so a rejected freshly issued token fails the handoff consistently.

## Regression evidence

- Before production edits, the backend redirect regression failed: expected
  `/oauth`, received `/c`; seven neighboring controller tests passed.
- After correcting an initial test route-ID setup error, all three frontend
  regressions failed against the unfixed implementation: `/oauth` fell through
  to `/login`, without exchanging the cookie or handling OAuth errors.
- The final focused frontend auth/routing run passed 47 tests, including a
  fourth callback case for an unauthorized profile response.
- The focused backend auth/controller/strategy run passed 32 tests.
- The database-backed Google contract suite passed four tests. Success uses a
  stub Google identity with real account persistence, cookies, token issuance,
  refresh authentication, and authenticated `/users/me`. Start and denied
  handshake cases use the real Google strategy without external network calls.

## Commands and gates

Commands use `npm.cmd` because PowerShell blocks the installed `npm.ps1` shim.
Installed Node was v26.2.0; CI specifies Node 20. Dependencies were already present.

| Directory | Command / gate | Result |
| --- | --- | --- |
| `frontend` | `npm.cmd test -- src/router/oauth.test.tsx src/router/ProtectedRoute.test.tsx src/features/auth src/pages/LoginPage.test.tsx` | PASS, 47 tests on final candidate |
| `frontend` | `npm.cmd run build` | PASS, includes TypeScript check; rerun after correction |
| `frontend` | `npm.cmd run lint` | PASS, one existing HomePage console warning |
| `frontend` | `npx.cmd eslint src/features/auth/api.ts src/lib/axios.ts src/router/index.tsx src/router/oauthLoader.ts src/router/oauth.test.tsx` | PASS on final candidate |
| `frontend` | `npm.cmd run test:cov -- --maxWorkers=2` | PASS before review correction, 337 tests; thresholds met |
| `frontend` | `npm.cmd run test:cov -- --maxWorkers=2 "--coverage.reportsDirectory=$env:TEMP/mojo-oauth-coverage" --coverage.reporter=text-summary` | PASS on final candidate: 338 tests, 55 suites; statements 81%, branches 75.23%, functions 79.56%, lines 82.07% |
| `frontend` | `node scripts/check-structure.mjs` | FAIL, baseline: requires `src/lib/socket.ts`, absent in HEAD |
| `server` | `npm.cmd test -- --runInBand auth.controller.spec.ts auth.service.spec.ts strategies.spec.ts` | PASS, 32 tests |
| `server` | `npm.cmd run test:cov -- --runInBand` | PASS, 202 tests in 20 suites; coverage thresholds met |
| `server` | `npm.cmd run build` and `npm.cmd run typecheck` | PASS; typecheck rerun after test teardown change |
| `server` | `npm.cmd run lint` | FAIL, baseline: explicit `any` at `src/modules/contacts/contacts.service.spec.ts:53`; seven existing console warnings |
| `server` | `npx.cmd eslint src/modules/auth/auth.controller.ts src/modules/auth/auth.controller.spec.ts test/contract-google.spec.ts` | PASS on final candidate |
| `server` | `node scripts/check-structure.mjs` | PASS |
| `server` | `npm.cmd run prisma:deploy`, then `npm.cmd run test:contract -- --runInBand contract-google.spec.ts` | PASS, isolated database migration and four contract cases |
| repository | `git diff --check` | PASS |
| separate verifier | Callback/ProtectedRoute tests and isolated profile-401 diagnostic | PASS after one correction cycle |
| external browser | Live Google consent and deployed browser cookie policy | BLOCKED: not exercised in this session |

The contract commands used a dedicated `mojo_oauth_test` database on the existing
local PostgreSQL container (port 5435), with Redis on port 6379. The database was
created for these checks and dropped afterward. The first contract run passed
assertions but did not exit due to retained connections; its owned Jest process
was stopped. Both Google suites now explicitly quit their Redis connections.
The rerun exited 0, though Jest still emitted its one-second shutdown warning.

The full feature gates are not green because of the baseline lint and structure
failures. Dependency reinstall/type regeneration, schema reset, and unrelated
schema/realtime suites were not needed for the changed routes and client wiring.
There are no dependency, schema, domain-service, or generated-contract changes
in this patch. Existing generated-type edits and other user changes were preserved.
Generated coverage changes were restored and temporary test artifacts removed.

## Independent review

A separate agent independently inspected the frozen candidate and ran production
route/Axios tests. It found a concrete first-candidate defect: when profile lookup
triggered transparent refresh from token A to B, the handoff returned A and
overwrote B. Its isolated diagnostic failed before correction.

The corrected profile request explicitly skips transparent refresh; a profile
401 now fails the handoff. Independent re-review passed six callback/guard tests
and an isolated diagnostic asserting one refresh, one profile request, a rejected
handoff, and no stored access token. No substantiated findings remain.

Overall status: partially verified. Automated OAuth coverage passes; live Google
consent/browser policy remains untested and the broader baseline gates fail.
