import { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io, Socket } from 'socket.io-client';
import { JwtService } from '@nestjs/jwt';
import { ConversationsService } from '@modules/conversations/conversations.service';
import { GroupsService } from '@modules/groups/groups.service';
import { PresenceService } from '@modules/presence/presence.service';
import { MessageCreatedPayload } from '@events/app-events';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimeListener } from './realtime.listener';

const receive = <T>(socket: Socket, event: string): Promise<T> => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error(`Missing ${event}`)), 2000);
  socket.once(event, (payload: T) => { clearTimeout(timeout); resolve(payload); });
});

describe('New conversation room subscriptions', () => {
  let gateway: RealtimeGateway;
  let listener: RealtimeListener;
  let server: RealtimeGateway['server'];
  let url: string;
  const clients: Socket[] = [];
  const getOne = jest.fn();

  beforeEach(async () => {
    getOne.mockReset().mockImplementation(async (viewer: string, id: string) => ({
      id, type: 'dm', otherUser: { id: viewer === 'alice' ? 'bob' : 'alice' },
    }));
    const conversations = { listConversationIds: jest.fn().mockResolvedValue([]), getOne };
    gateway = new RealtimeGateway(
      { increment: jest.fn(), decrement: jest.fn() } as unknown as PresenceService,
      { verify: (token: string) => ({ sub: token }) } as JwtService,
      conversations as unknown as ConversationsService,
    );
    server = new Server();
    gateway.server = server;
    gateway.afterInit(server);
    // Acknowledge only after the actual connection handler completes its joins.
    server.on('connection', (socket) => {
      void gateway.handleConnection(socket).then(() => socket.emit('presence:changed', {
        userId: socket.data.user.id, status: 'online',
      }));
      socket.on('typing:start', (payload) => gateway.handleTypingStart(socket, payload));
    });
    server.listen(0);
    const address = server.httpServer.address() as AddressInfo;
    url = `http://127.0.0.1:${address.port}`;
    listener = new RealtimeListener(gateway, conversations as unknown as ConversationsService,
      {} as GroupsService);
  });

  afterEach(async () => {
    clients.splice(0).forEach((socket) => socket.close());
    await new Promise<void>((resolve) => server.close(() => resolve()));
    jest.restoreAllMocks();
  });

  const connect = async (user: string) => {
    const socket = io(url, { auth: { token: user }, transports: ['websocket'], reconnection: false, autoConnect: false });
    clients.push(socket);
    const ready = receive(socket, 'presence:changed');
    socket.connect();
    await ready;
    return socket;
  };

  it('broadcasts an already committed presence event without another database write', () => {
    const emit = jest.spyOn(server, 'emit');
    listener.handlePresenceChanged({ userId: 'alice', status: 'online' });
    expect(emit).toHaveBeenCalledWith('presence:changed', { userId: 'alice', status: 'online' });
  });

  it('delivers immediately in both directions and to other tabs without reconnecting', async () => {
    const alice = await connect('alice');
    const aliceTab = await connect('alice');
    const bob = await connect('bob');
    const outsider = await connect('outsider');
    const originalIds = clients.map((socket) => socket.id);
    const created = receive<{ conversation: { id: string; otherUser: { id: string } } }>(bob, 'conversation:new');

    await listener.handleConversationCreated({
      conversationId: 'new-dm', participantIds: ['alice', 'bob'], recipientIds: ['bob'],
    });
    expect((await created).conversation).toMatchObject({ id: 'new-dm', otherUser: { id: 'alice' } });
    expect(server.sockets.adapter.rooms.get('conversation:new-dm')).toEqual(new Set([alice.id, aliceTab.id, bob.id]));
    expect(server.sockets.sockets.get(outsider.id!)!.rooms.has('conversation:new-dm')).toBe(false);

    for (const senderId of ['alice', 'bob']) {
      const received = [alice, aliceTab, bob].map((socket) => receive(socket, 'message:new'));
      const message = { id: senderId, conversationId: 'new-dm', senderId, content: 'hello' } as MessageCreatedPayload['message'];
      listener.handleMessageCreated({ conversationId: 'new-dm', message });
      expect(await Promise.all(received)).toEqual(Array(3).fill({ message }));
    }
    const typing = receive(bob, 'typing:start');
    alice.emit('typing:start', { conversationId: 'new-dm' });
    expect(await typing).toEqual({ conversationId: 'new-dm', userId: 'alice' });
    const deleted = receive(bob, 'message:deleted');
    listener.handleMessageDeleted({ conversationId: 'new-dm', messageId: 'alice' });
    expect(await deleted).toEqual({ conversationId: 'new-dm', messageId: 'alice' });
    const read = receive(alice, 'message:status');
    listener.handleMessageRead({ conversationId: 'new-dm', lastReadMessageId: 'alice', userId: 'bob' });
    expect(await read).toMatchObject({ conversationId: 'new-dm', status: 'read', userId: 'bob' });
    expect(clients.map((socket) => socket.id)).toEqual(originalIds);
  });

  it('waits for remote servers before notifying the recipient', async () => {
    await connect('alice');
    jest.spyOn(server.sockets.adapter, 'serverCount').mockResolvedValue(2);
    let acknowledge!: (results: boolean[]) => void;
    const remote = jest.spyOn(server, 'serverSideEmitWithAck').mockImplementation(() =>
      new Promise<boolean[]>((resolve) => { acknowledge = resolve; }));
    const creating = listener.handleConversationCreated({
      conversationId: 'new-dm', participantIds: ['alice', 'bob'], recipientIds: ['bob'],
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(remote).toHaveBeenCalledWith('conversation:join', { conversationId: 'new-dm', participantIds: ['alice', 'bob'] });
    expect(getOne).not.toHaveBeenCalled();
    acknowledge([true]);
    await creating;
    expect(getOne).toHaveBeenCalledWith('bob', 'new-dm');
  });

  it('propagates remote join failures instead of announcing an unsubscribed conversation', async () => {
    jest.spyOn(server.sockets.adapter, 'serverCount').mockResolvedValue(2);
    jest.spyOn(server, 'serverSideEmitWithAck').mockResolvedValue([false]);
    await expect(listener.handleConversationCreated({
      conversationId: 'new-dm', participantIds: ['alice', 'bob'], recipientIds: ['bob'],
    })).rejects.toThrow('Failed to join');
    expect(getOne).not.toHaveBeenCalled();
  });

  it('acknowledges a cluster request only after its local socket has joined', async () => {
    const alice = await connect('alice');
    const localSocket = server.sockets.sockets.get(alice.id!)!;
    const join = localSocket.join.bind(localSocket);
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    jest.spyOn(localSocket, 'join').mockImplementation(async (room) => {
      await pending;
      await join(room);
    });
    const ack = jest.fn();
    // This is the namespace dispatcher called by the Redis adapter on another node.
    server.sockets._onServerSideEmit(['conversation:join', {
      conversationId: 'new-dm', participantIds: ['alice', 'offline-bob'],
    }, ack]);
    expect(ack).not.toHaveBeenCalled();
    finish();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(localSocket.rooms.has('conversation:new-dm')).toBe(true);
    expect(ack).toHaveBeenCalledWith(true);
  });
});
