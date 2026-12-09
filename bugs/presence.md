# Bug: Message read status set to read once one member of the chat group has read the message

## Observed behaviour

When a user send a message in a group chat of 3+ members, once another member has read the message the message status is set to read for the sender via a socket event

## Expected behaviour

When the message is read by all chat group members, only then the message status is updated to the read status for the sender

## Reproduction

1. Sign in with user A
2. User A creates a group conversation with firend users user B and user C
3. Sign in with user B but in different browser or session
4. User A send message 
5. User B read the message
6. The message status will be updated to Read at User's A chat window


## Acceptance criteria

- Message status read is only set when all chat group members read the message


## Evidence and starting points

- Relevant files: [conversations.service.ts, conversations.controller.ts, useReadReceipts.ts]