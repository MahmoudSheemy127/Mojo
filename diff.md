diff --git a/server/src/common/utils/message-view.spec.ts b/server/src/common/utils/message-view.spec.ts
index 1d965a4..856305c 100644
--- a/server/src/common/utils/message-view.spec.ts
+++ b/server/src/common/utils/message-view.spec.ts
@@ -11,7 +11,34 @@ const message = {
   attachments: [],
 } as MessageWithAttachments;
 
-describe('DM receipt serialization', () => {
+describe('Receipt serialization', () => {
+  it.each([null, '01ARZ3NDEKTSV4RRFFQ69G5FA0'])(
+    'keeps group messages sent when a recipient marker is %s',
+    (lastReadMessageId) => {
+      expect(
+        toMessageView(message, {
+          participantIds: ['alice', 'bob', 'carol'],
+          reads: [
+            { userId: 'bob', lastReadMessageId: id },
+            { userId: 'carol', lastReadMessageId },
+          ],
+        }).status,
+      ).toBe('sent');
+    },
+  );
+
+  it('requires every group recipient, excluding the sender and outsiders', () => {
+    const context = {
+      participantIds: ['alice', 'bob', 'carol'],
+      reads: [{ userId: 'bob', lastReadMessageId: id }],
+    };
+    expect(toMessageView(message, context).status).toBe('sent');
+    context.reads.push({ userId: 'outsider', lastReadMessageId: id });
+    expect(toMessageView(message, context).status).toBe('sent');
+    context.reads.push({ userId: 'carol', lastReadMessageId: id });
+    expect(toMessageView(message, context).status).toBe('read');
+  });
+
   it.each([
     [null, 'sent'],
     ['01ARZ3NDEKTSV4RRFFQ69G5FA0', 'sent'],
diff --git a/server/src/common/utils/message-view.ts b/server/src/common/utils/message-view.ts
index 2cbe656..12caa6c 100644
--- a/server/src/common/utils/message-view.ts
+++ b/server/src/common/utils/message-view.ts
@@ -12,14 +12,33 @@ import { ulidToSequence } from './ulid';
 export type MessageWithAttachments = Prisma.MessageGetPayload<{ include: { attachments: true } }>;
 
 /** Map a Message row to the contract Message shape (oldest→newest callers handle ordering). */
-export interface DmReceiptContext {
+export interface ReceiptContext {
   participantIds: readonly string[];
   reads: readonly { userId: string; lastReadMessageId: string | null }[];
 }
 
+/** A sender's own marker is irrelevant; every current recipient must have read. */
+export function isMessageRead(
+  message: { id: string; senderId: string },
+  receipts: ReceiptContext,
+): boolean {
+  const recipients = receipts.participantIds.filter((id) => id !== message.senderId);
+  return (
+    recipients.length > 0 &&
+    recipients.every((userId) =>
+      receipts.reads.some(
+        (read) =>
+          read.userId === userId &&
+          read.lastReadMessageId !== null &&
+          read.lastReadMessageId >= message.id,
+      ),
+    )
+  );
+}
+
 export function toMessageView(
   message: MessageWithAttachments,
-  receipts?: DmReceiptContext,
+  receipts?: ReceiptContext,
 ): MessageView {
   return {
     id: message.id,
@@ -39,15 +58,7 @@ export function toMessageView(
         kind: a.kind.toLowerCase() as 'image' | 'file',
       }),
     ),
-    status: receipts?.reads.some(
-      (read) =>
-        read.userId !== message.senderId &&
-        receipts.participantIds.includes(read.userId) &&
-        read.lastReadMessageId !== null &&
-        read.lastReadMessageId >= message.id,
-    )
-      ? 'read'
-      : 'sent',
+    status: receipts && isMessageRead(message, receipts) ? 'read' : 'sent',
     createdAt: message.createdAt.toISOString(),
     deletedAt: message.deletedAt ? message.deletedAt.toISOString() : null,
   };
diff --git a/server/src/modules/conversations/conversations.service.spec.ts b/server/src/modules/conversations/conversations.service.spec.ts
index 8245734..f60d5ba 100644
--- a/server/src/modules/conversations/conversations.service.spec.ts
+++ b/server/src/modules/conversations/conversations.service.spec.ts
@@ -72,7 +72,7 @@ describe('ConversationsService', () => {
     userChat: { createMany: jest.Mock };
     user: { findUnique: jest.Mock };
     relation: { findFirst: jest.Mock };
-    message: { count: jest.Mock; findFirst: jest.Mock };
+    message: { count: jest.Mock; findFirst: jest.Mock; findMany: jest.Mock };
     conversationRead: { upsert: jest.Mock; createMany: jest.Mock; updateMany: jest.Mock };
     $transaction: jest.Mock;
   };
@@ -90,6 +90,7 @@ describe('ConversationsService', () => {
       user: { findUnique: jest.fn().mockResolvedValue({ id: 'u2' }) },
       relation: { findFirst: jest.fn().mockResolvedValue({ id: 'fr' }) },
       message: {
+        findMany: jest.fn().mockResolvedValue([]),
         count: jest.fn().mockResolvedValue(0),
         findFirst: jest.fn().mockResolvedValue(null),
       },
@@ -331,6 +332,83 @@ describe('ConversationsService', () => {
   });
 
   describe('markRead', () => {
+    it('hydrates group previews only after all recipients read', async () => {
+      const id = '01ARZ3NDEKTSV4RRFFQ69G5FA1';
+      const reads = [{ userId: 'u2', lastReadMessageId: id }];
+      prisma.conversation.findUnique.mockResolvedValue(
+        groupRow({
+          lastMessage: {
+            id,
+            senderId: 'u1',
+            conversationId: 'g-conv',
+            content: 'hello',
+            attachments: [],
+            createdAt: new Date(),
+            deletedAt: null,
+          },
+          reads,
+        }),
+      );
+      expect((await service.getOne('u1', 'g-conv')).lastMessage?.status).toBe('sent');
+      reads.push({ userId: '3c0377c4-6066-4a72-aef7-ae3129380cd6', lastReadMessageId: id });
+      expect((await service.getOne('u1', 'g-conv')).lastMessage?.status).toBe('read');
+    });
+
+    it('does not emit group receipts when marker persistence fails', async () => {
+      prisma.conversation.findUnique.mockResolvedValue(groupRow());
+      prisma.message.findFirst.mockResolvedValue({ id: 'm1' });
+      prisma.conversationRead.updateMany.mockRejectedValue(new Error('DB unavailable'));
+      await expect(service.markRead('u2', 'g-conv', 'm1')).rejects.toThrow('DB unavailable');
+      expect(events.emit).not.toHaveBeenCalled();
+    });
+
+    it('does not broadcast a group receipt when another recipient has no marker', async () => {
+      prisma.conversation.findUnique.mockResolvedValue(
+        groupRow({
+          reads: [{ userId: 'u2', lastReadMessageId: 'm1' }],
+        }),
+      );
+      prisma.message.findFirst.mockResolvedValue({ id: 'm1' });
+      prisma.message.findMany.mockResolvedValue([{ id: 'm1', senderId: 'u1' }]);
+      await service.markRead('u2', 'g-conv', 'm1');
+      expect(events.emit).not.toHaveBeenCalled();
+    });
+
+    it('broadcasts each fully read group message, including earlier messages by different senders', async () => {
+      const third = '3c0377c4-6066-4a72-aef7-ae3129380cd6';
+      prisma.conversation.findUnique.mockResolvedValueOnce(groupRow()).mockResolvedValue(
+        groupRow({
+          reads: [
+            { userId: 'u1', lastReadMessageId: 'm1' },
+            { userId: third, lastReadMessageId: 'm2' },
+            { userId: 'u2', lastReadMessageId: 'm3' },
+          ],
+        }),
+      );
+      prisma.message.findFirst.mockResolvedValue({ id: 'm3' });
+      prisma.message.findMany.mockResolvedValue([
+        { id: 'm1', senderId: third },
+        { id: 'm2', senderId: 'u1' },
+        { id: 'm3', senderId: 'u1' },
+      ]);
+      await service.markRead('u2', 'g-conv', 'm3');
+      expect(events.emit.mock.calls).toEqual(
+        ['m1', 'm2'].map((lastReadMessageId) => [
+          AppEvent.MessageRead,
+          { conversationId: 'g-conv', lastReadMessageId, userId: 'u2' },
+        ]),
+      );
+    });
+
+    it('does not regress or rebroadcast duplicate group markers', async () => {
+      prisma.conversation.findUnique.mockResolvedValue(groupRow());
+      prisma.message.findFirst.mockResolvedValue({ id: 'm1' });
+      prisma.conversationRead.updateMany.mockResolvedValue({ count: 0 });
+      await service.markRead('u2', 'g-conv', 'm1');
+      expect(prisma.conversationRead.upsert).not.toHaveBeenCalled();
+      expect(events.emit).not.toHaveBeenCalled();
+    });
+
     it('hydrates the last-message preview using the recipient marker', async () => {
       const id = '01ARZ3NDEKTSV4RRFFQ69G5FA1';
       prisma.conversation.findUnique.mockResolvedValue(
diff --git a/server/src/modules/conversations/conversations.service.ts b/server/src/modules/conversations/conversations.service.ts
index e169d88..5b0c8e5 100644
--- a/server/src/modules/conversations/conversations.service.ts
+++ b/server/src/modules/conversations/conversations.service.ts
@@ -10,7 +10,7 @@ import { ConversationType, Prisma, RelationType } from '@prisma/client';
 import { PrismaService } from '../../prisma/prisma.service';
 import { ContactsService } from '../contacts/contacts.service';
 import { decodeCursor, encodeCursor } from '../../common/utils/cursor';
-import { toMessageView } from '../../common/utils/message-view';
+import { isMessageRead, toMessageView } from '../../common/utils/message-view';
 import { canonicalDmKey } from '../../common/utils/dm-key';
 import {
   AppEvent,
@@ -236,29 +236,54 @@ export class ConversationsService {
       });
     }
 
-    if (row.type === ConversationType.DM) {
-      const advanced = await this.prisma.$transaction(async (tx) => {
-        // Insert an empty marker safely even when REST and socket requests race.
-        await tx.conversationRead.createMany({
-          data: [{ userId: callerId, conversationId }],
-          skipDuplicates: true,
-        });
-        return tx.conversationRead.updateMany({
-          where: {
-            userId: callerId,
-            conversationId,
-            OR: [{ lastReadMessageId: null }, { lastReadMessageId: { lt: lastReadMessageId } }],
-          },
-          data: { lastReadMessageId, lastReadAt: new Date() },
-        });
+    const advanced = await this.prisma.$transaction(async (tx) => {
+      // Insert an empty marker safely even when REST and socket requests race.
+      await tx.conversationRead.createMany({
+        data: [{ userId: callerId, conversationId }],
+        skipDuplicates: true,
       });
-      if (advanced.count === 0) return;
-    } else {
-      await this.prisma.conversationRead.upsert({
-        where: { userId_conversationId: { userId: callerId, conversationId } },
-        create: { userId: callerId, conversationId, lastReadMessageId, lastReadAt: new Date() },
-        update: { lastReadMessageId, lastReadAt: new Date() },
+      return tx.conversationRead.updateMany({
+        where: {
+          userId: callerId,
+          conversationId,
+          OR: [{ lastReadMessageId: null }, { lastReadMessageId: { lt: lastReadMessageId } }],
+        },
+        data: { lastReadMessageId, lastReadAt: new Date() },
+      });
+    });
+    if (advanced.count === 0) return;
+
+    if (row.type === ConversationType.GROUP) {
+      // Read fresh markers AFTER commit: concurrent readers must see each other's progress.
+      const current = await this.prisma.conversation.findUnique({
+        where: { id: conversationId },
+        include: conversationInclude,
       });
+      if (!current) return;
+      const receipts = {
+        participantIds: current.group?.members.map((m) => m.userId) ?? [],
+        reads: current.reads,
+      };
+      const previous = row.reads.find((r) => r.userId === callerId)?.lastReadMessageId;
+      const messages = await this.prisma.message.findMany({
+        where: {
+          conversationId,
+          senderId: { not: callerId },
+          id: { lte: lastReadMessageId, ...(previous ? { gt: previous } : {}) },
+        },
+        select: { id: true, senderId: true },
+      });
+      // Group clients apply receipts to individual messages, not a cumulative watermark.
+      for (const message of messages) {
+        if (isMessageRead(message, receipts)) {
+          this.events.emit(AppEvent.MessageRead, {
+            conversationId,
+            lastReadMessageId: message.id,
+            userId: callerId,
+          } satisfies MessageReadPayload);
+        }
+      }
+      return;
     }
 
     // Marker committed; notify senders over the socket.
@@ -352,12 +377,13 @@ export class ConversationsService {
     const base = {
       id: row.id,
       lastMessage: row.lastMessage
-        ? toMessageView(
-            row.lastMessage,
-            row.type === ConversationType.DM
-              ? { participantIds: row.userChats.map((u) => u.userId), reads: row.reads }
-              : undefined,
-          )
+        ? toMessageView(row.lastMessage, {
+            participantIds:
+              row.type === ConversationType.DM
+                ? row.userChats.map((u) => u.userId)
+                : (row.group?.members.map((m) => m.userId) ?? []),
+            reads: row.reads,
+          })
         : null,
       lastActivityAt: row.lastActivityAt.toISOString(),
       unreadCount,
diff --git a/server/src/modules/messages/messages.service.spec.ts b/server/src/modules/messages/messages.service.spec.ts
index 2618cc5..6df7d8a 100644
--- a/server/src/modules/messages/messages.service.spec.ts
+++ b/server/src/modules/messages/messages.service.spec.ts
@@ -88,6 +88,22 @@ describe('MessagesService', () => {
   });
 
   describe('list', () => {
+    it('hydrates group history only through the slowest recipient marker', async () => {
+      const ids = ['01ARZ3NDEKTSV4RRFFQ69G5FA0', '01ARZ3NDEKTSV4RRFFQ69G5FA1'];
+      prisma.conversation.findUnique.mockResolvedValue(
+        groupConvo({
+          group: { members: ['u1', 'u2', 'u3'].map((userId) => ({ userId })) },
+          reads: [
+            { userId: 'u2', lastReadMessageId: ids[1] },
+            { userId: 'u3', lastReadMessageId: ids[0] },
+          ],
+        }),
+      );
+      prisma.message.findMany.mockResolvedValue([...ids].reverse().map((id) => messageRow(id)));
+      const result = await service.list('u1', 'g1', 30, undefined);
+      expect(result.data.map((m) => m.status)).toEqual(['read', 'sent']);
+    });
+
     it('hydrates cumulative DM receipts from the other participant marker', async () => {
       const ids = [
         '01ARZ3NDEKTSV4RRFFQ69G5FA0',
diff --git a/server/src/modules/messages/messages.service.ts b/server/src/modules/messages/messages.service.ts
index ba2f930..b95c3c2 100644
--- a/server/src/modules/messages/messages.service.ts
+++ b/server/src/modules/messages/messages.service.ts
@@ -64,10 +64,13 @@ export class MessagesService {
     cursor: string | undefined,
   ): Promise<Paginated<MessageView>> {
     const conversation = await this.assertParticipant(callerId, conversationId);
-    const receipts =
-      conversation.type === ConversationType.DM
-        ? { participantIds: conversation.userChats.map((u) => u.userId), reads: conversation.reads }
-        : undefined;
+    const receipts = {
+      participantIds:
+        conversation.type === ConversationType.DM
+          ? conversation.userChats.map((u) => u.userId)
+          : (conversation.group?.members.map((m) => m.userId) ?? []),
+      reads: conversation.reads,
+    };
 
     const after = decodeCursor<HistoryCursor>(cursor);
     const rows = await this.prisma.message.findMany({
