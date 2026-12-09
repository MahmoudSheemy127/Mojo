import { toMessageView, MessageWithAttachments } from './message-view';

const id = '01ARZ3NDEKTSV4RRFFQ69G5FA1';
const message = {
  id,
  conversationId: 'dm',
  senderId: 'alice',
  content: 'hello',
  createdAt: new Date(),
  deletedAt: null,
  attachments: [],
} as MessageWithAttachments;

describe('DM receipt serialization', () => {
  it.each([
    [null, 'sent'],
    ['01ARZ3NDEKTSV4RRFFQ69G5FA0', 'sent'],
    [id, 'read'],
    ['01ARZ3NDEKTSV4RRFFQ69G5FA2', 'read'],
  ])('maps recipient marker %s to %s', (lastReadMessageId, status) => {
    expect(
      toMessageView(message, {
        participantIds: ['alice', 'bob'],
        reads: [{ userId: 'bob', lastReadMessageId }],
      }).status,
    ).toBe(status);
  });

  it('ignores the sender and nonparticipants, and defaults to sent without context', () => {
    expect(toMessageView(message).status).toBe('sent');
    expect(
      toMessageView(message, {
        participantIds: ['alice', 'bob'],
        reads: [
          { userId: 'alice', lastReadMessageId: id },
          { userId: 'outsider', lastReadMessageId: id },
        ],
      }).status,
    ).toBe('sent');
  });
});
