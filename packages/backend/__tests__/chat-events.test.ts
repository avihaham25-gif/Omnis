import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock ioredis
vi.mock('ioredis', () => {
  const mockHset = vi.fn().mockResolvedValue(1);
  const mockExpire = vi.fn().mockResolvedValue(1);
  const mockExists = vi.fn().mockResolvedValue(1);
  const mockHget = vi.fn().mockResolvedValue(null);
  const mockHvals = vi.fn().mockResolvedValue([]);
  const mockHkeys = vi.fn().mockResolvedValue([]);
  const mockEval = vi.fn().mockResolvedValue('ok');
  const mockSrem = vi.fn().mockResolvedValue(1);
  const mockSmembers = vi.fn().mockResolvedValue([]);
  const mockDel = vi.fn().mockResolvedValue(1);
  const mockLrange = vi.fn().mockResolvedValue([]);
  const mockRpush = vi.fn().mockResolvedValue(1);
  const mockOn = vi.fn();
  const mockPipeline = vi.fn().mockReturnValue({
    del: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([]),
  });

  const RedisMock = vi.fn(function (this: Record<string, unknown>) {
    this.hset = mockHset;
    this.expire = mockExpire;
    this.exists = mockExists;
    this.hget = mockHget;
    this.hvals = mockHvals;
    this.hkeys = mockHkeys;
    this.eval = mockEval;
    this.srem = mockSrem;
    this.smembers = mockSmembers;
    this.del = mockDel;
    this.lrange = mockLrange;
    this.rpush = mockRpush;
    this.pipeline = mockPipeline;
    this.on = mockOn;
  }) as unknown;

  return { default: RedisMock };
});

// Mock pg
vi.mock('pg', () => {
  const mockQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
  const MockPool = vi.fn(function (this: Record<string, unknown>) {
    this.query = mockQuery;
  }) as unknown;
  return { default: { Pool: MockPool } };
});

// Mock session-manager
vi.mock('../src/services/session-manager.js', () => ({
  validateSession: vi.fn().mockResolvedValue(true),
  getAlias: vi.fn().mockResolvedValue(3),
  assignAlias: vi.fn().mockResolvedValue(3),
  createSession: vi.fn().mockResolvedValue('mock-token'),
}));

// Mock chat-room-manager
vi.mock('../src/services/chat-room-manager.js', () => ({
  joinRoom: vi.fn().mockResolvedValue({ success: true, alias: 3 }),
  leaveRoom: vi.fn().mockResolvedValue({ roomClosed: false, subTopicId: 'sub-1' }),
  getRoomState: vi.fn().mockResolvedValue({
    id: 'room-1',
    subTopicId: 'sub-1',
    systemPrompt: { clauses: [{ content: 'Test' }] },
    participants: [1, 3],
    status: 'active',
    createdAt: '2024-01-01T00:00:00.000Z',
  }),
}));

import { Server as SocketIOServer } from 'socket.io';
import { createServer } from 'node:http';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import { registerChatEvents } from '../src/events/chat-events.js';
import { validateSession, getAlias } from '../src/services/session-manager.js';
import { joinRoom, leaveRoom, getRoomState } from '../src/services/chat-room-manager.js';
import { redis } from '../src/redis/index.js';
import { serialize, deserialize } from '../src/redis/index.js';
import type { ProcessedMessage } from '@omnis/shared';

describe('Chat WebSocket Events', () => {
  let io: SocketIOServer;
  let httpServer: ReturnType<typeof createServer>;
  let port: number;

  function createClient(token?: string): ClientSocket {
    return ioc(`http://localhost:${port}`, {
      autoConnect: false,
      auth: token !== undefined ? { token } : {},
    });
  }

  function waitForEvent(socket: ClientSocket, event: string): Promise<unknown> {
    return new Promise((resolve) => {
      socket.once(event, (data: unknown) => resolve(data));
    });
  }

  beforeEach(async () => {
    // Reset all mocks
    vi.mocked(validateSession).mockReset().mockResolvedValue(true);
    vi.mocked(getAlias).mockReset().mockResolvedValue(3);
    vi.mocked(joinRoom).mockReset().mockResolvedValue({ success: true, alias: 3 });
    vi.mocked(leaveRoom).mockReset().mockResolvedValue({ roomClosed: false, subTopicId: 'sub-1' });
    vi.mocked(getRoomState).mockReset().mockResolvedValue({
      id: 'room-1',
      subTopicId: 'sub-1',
      systemPrompt: { clauses: [{ content: 'Test' }] },
      participants: [1, 3],
      status: 'active',
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    vi.mocked(redis.rpush).mockReset().mockResolvedValue(1);

    // Create fresh server
    httpServer = createServer();
    io = new SocketIOServer(httpServer, {
      cors: { origin: '*' },
    });
    registerChatEvents(io);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        const addr = httpServer.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterEach(async () => {
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  describe('connection', () => {
    it('should authenticate with session token from handshake', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      expect(validateSession).toHaveBeenCalledWith('valid-token');
      client.disconnect();
    });

    it('should disconnect if no token provided', async () => {
      const client = createClient(undefined);
      // Remove the auth entirely
      (client as unknown as { auth: Record<string, unknown> }).auth = {};
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('disconnect', () => resolve());
      });

      client.disconnect();
    });

    it('should disconnect if token is invalid', async () => {
      vi.mocked(validateSession).mockResolvedValue(false);

      const client = createClient('invalid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('disconnect', () => resolve());
      });

      expect(validateSession).toHaveBeenCalledWith('invalid-token');
      client.disconnect();
    });
  });

  describe('join-room', () => {
    it('should join Socket.IO room on success and return alias via callback', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: true, alias: 3 });
      expect(joinRoom).toHaveBeenCalledWith('room-1', 'valid-token');
      client.disconnect();
    });

    it('should broadcast participant-joined to room', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const participantJoinedPromise = waitForEvent(client, 'participant-joined');

      client.emit('join-room', { roomId: 'room-1' }, () => {});

      const joined = await participantJoinedPromise;
      expect(joined).toEqual({
        alias: 3,
        participants: [1, 3],
      });

      client.disconnect();
    });

    it('should return error for full room', async () => {
      vi.mocked(joinRoom).mockResolvedValue({ success: false, reason: 'room_full' });

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('join-room', { roomId: 'room-full' }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: false, reason: 'room_full' });
      client.disconnect();
    });
  });

  describe('send-message', () => {
    it('should emit message-processing to sender', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Join room first
      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const processingPromise = waitForEvent(client, 'message-processing');

      client.emit('send-message', { roomId: 'room-1', content: 'Hello world' });

      const processing = await processingPromise;
      expect(processing).toEqual({ roomId: 'room-1', status: 'processing' });

      client.disconnect();
    });

    it('should broadcast raw message content directly without AI mediation', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const newMessagePromise = waitForEvent(client, 'new-message');

      client.emit('send-message', { roomId: 'room-1', content: 'Test message' });

      const msg = await newMessagePromise as ProcessedMessage;
      expect(msg.content).toBe('Test message');
      expect(msg.senderAlias).toBe(3);
      expect(msg.processingType).toBe('transformed');

      client.disconnect();
    });

    it('should broadcast processed message to room', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const newMessagePromise = waitForEvent(client, 'new-message');

      client.emit('send-message', { roomId: 'room-1', content: 'Hello everyone' });

      const msg = await newMessagePromise as ProcessedMessage;
      expect(msg.content).toBe('Hello everyone');
      expect(msg.senderAlias).toBe(3);
      expect(msg.processingType).toBe('transformed');

      client.disconnect();
    });

    it('should store message in Redis', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const newMessagePromise = waitForEvent(client, 'new-message');

      client.emit('send-message', { roomId: 'room-1', content: 'Stored text' });

      await newMessagePromise;

      expect(redis.rpush).toHaveBeenCalledWith(
        'messages:room-1',
        expect.any(String)
      );

      const stored = vi.mocked(redis.rpush).mock.calls[0][1] as string;
      const parsed = deserialize<ProcessedMessage>(stored);
      expect(parsed.content).toBe('Stored text');
      expect(parsed.senderAlias).toBe(3);

      client.disconnect();
    });

    it('should emit error if sender is not a participant', async () => {
      vi.mocked(getAlias).mockResolvedValue(null);

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const errorPromise = waitForEvent(client, 'error');

      client.emit('send-message', { roomId: 'room-1', content: 'Test' });

      const error = await errorPromise;
      expect(error).toEqual({ message: 'Not a participant in this room' });

      client.disconnect();
    });
  });

  describe('leave-room', () => {
    it('should leave Socket.IO room and broadcast participant-left', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Join first
      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      // Leave the room
      client.emit('leave-room', { roomId: 'room-1' });

      // Wait a tick for the event to be processed
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(leaveRoom).toHaveBeenCalledWith('room-1', 'valid-token');
      client.disconnect();
    });
  });
});
