// src/common/utils/message-view.ts
// Serializes a persisted Message (+ its attachments) into the contract-shaped MessageView
// (docs/contract/_common.yaml#Message). Shared by ConversationsService (lastMessage preview),
// MessagesService (history + send response), and the realtime layer (message:new broadcast)
// so every surface emits the exact same shape. The numeric `sequence` is derived from the
// ULID id (prisma-schema-design.md note 3) — there is no sequence column.
import { Prisma } from '@prisma/client';
import { AttachmentView, MessageView } from '../types/conversation-view';
import { ulidToSequence } from './ulid';

/** A Message row with its attachments eagerly loaded — the input the serializer needs. */
export type MessageWithAttachments = Prisma.MessageGetPayload<{ include: { attachments: true } }>;

/** Map a Message row to the contract Message shape (oldest→newest callers handle ordering). */
export interface ReceiptContext {
  participantIds: readonly string[];
  reads: readonly { userId: string; lastReadMessageId: string | null }[];
}

/** A sender's own marker is irrelevant; every current recipient must have read. */
export function isMessageRead(
  message: { id: string; senderId: string },
  receipts: ReceiptContext,
): boolean {
  const recipients = receipts.participantIds.filter((id) => id !== message.senderId);
  return (
    recipients.length > 0 &&
    recipients.every((userId) =>
      receipts.reads.some(
        (read) =>
          read.userId === userId &&
          read.lastReadMessageId !== null &&
          read.lastReadMessageId >= message.id,
      ),
    )
  );
}

export function toMessageView(
  message: MessageWithAttachments,
  receipts?: ReceiptContext,
): MessageView {
  return {
    id: message.id,
    conversationId: message.conversationId,
    sequence: ulidToSequence(message.id),
    senderId: message.senderId,
    // Null when soft-deleted (FR-16); the row stays so the FE renders the placeholder.
    content: message.content,
    attachments: message.attachments.map(
      (a): AttachmentView => ({
        id: a.id,

        url: a.url,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        kind: a.kind.toLowerCase() as 'image' | 'file',
      }),
    ),
    status: receipts && isMessageRead(message, receipts) ? 'read' : 'sent',
    createdAt: message.createdAt.toISOString(),
    deletedAt: message.deletedAt ? message.deletedAt.toISOString() : null,
  };
}
