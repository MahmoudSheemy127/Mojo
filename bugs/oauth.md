# Bug: OAuth flow is not complete

## Observed behaviour

When user signs in or signs up with google oAuth, the user is redirected back to the frontend /login page in frontend and the token is not fetched from backend, it seems there is a flaw within the OAuth flow

## Expected behaviour

When a user signs in with Google option, the user should be redirected to homepage logged in with his user, the token shall be fetched normally

## Reproduction

1. Sign in with user A via google
2. User A is redirected back to login page



## Acceptance criteria

- Message status read is only set when all chat group members read the message


## Evidence and starting points
- Another route to be implemented in frontend side /oauth [@auth.controller.ts]
- In the OAuth controller in Backend side after successfull token generation res.redirect shall be called to /oauth route at frontend side, once this endpoint is called on the frontend side the frontend shall call server/refresh to fetch the refresh token [@api.ts]

