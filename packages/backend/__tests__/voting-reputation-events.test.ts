import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock ioredis
vi.mock('ioredis', () => {
  const mockHset = vi.fn().mockResolvedValue(1);
  const mockExpire = vi.fn().mockResolvedValue(1);
  const mockExists = vi.fn().mockResolvedValue(1);
  const mockHget = vi.fn().mockResolvedValue(null);
  const mockHvals = vi.fn().mockResolvedValue([]);
  const mockHkeys = vi.fn().mockResolvedValue([]);
  const mockHgetall = vi.fn().mockResolvedValue({});
  const mockHincrby = vi.fn().mockResolvedValue(1);
  const mockHincrbyfloat = vi.fn().mockResolvedValue('1.0');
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
    this.hgetall = mockHgetall;
    this.hincrby = mockHincrby;
    this.hincrbyfloat = mockHincrbyfloat;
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

// Mock voting-service
vi.mock('../src/services/voting-service.js', () => ({
  proposeChange: vi.fn().mockResolvedValue({
    id: 'vote-123',
    roomId: 'room-1',
    proposedPrompt: { clauses: [{ content: 'New rule' }] },
    proposerAlias: 3,
    votes: new Map([[3, true]]),
    status: 'active',
    requiredApprovals: 3,
  }),
  castVote: vi.fn().mockResolvedValue({ status: 'pending', currentVotes: 2 }),
  getVoteStatus: vi.fn().mockResolvedValue({ status: 'pending', currentVotes: 1 }),
}));

// Mock reputation-engine
vi.mock('../src/services/reputation-engine.js', () => ({
  updateReputation: vi.fn().mockResolvedValue(undefined),
  hashSessionToken: vi.fn().mockReturnValue('hashed'),
  calculateReputation: vi.fn(),
  getSubTopicReputation: vi.fn(),
  getReputationBreakdown: vi.fn(),
}));

// Mock chat-room-manager (needed for validateSystemPrompt import in voting-service)
vi.mock('../src/services/chat-room-manager.js', () => ({
  joinRoom: vi.fn().mockResolvedValue({ success: true, alias: 3 }),
  leaveRoom: vi.fn().mockResolvedValue({ roomClosed: false, subTopicId: 'sub-1' }),
  getRoomState: vi.fn().mockResolvedValue(null),
  validateSystemPrompt: vi.fn().mockReturnValue({ valid: true }),
}));

// Mock ai-mediator
vi.mock('../src/services/ai-mediator.js', () => ({
  processMessage: vi.fn().mockResolvedValue({
    content: 'Processed',
    senderAlias: 3,
    processingType: 'transformed',
    timestamp: new Date(),
  }),
}));

import { Server as SocketIOServer } from 'socket.io';
import { createServer } from 'node:http';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import { registerChatEvents } from '../src/events/chat-events.js';
import { registerVotingReputationEvents } from '../src/events/voting-reputation-events.js';
import { validateSession, getAlias } from '../src/services/session-manager.js';
import { proposeChange, castVote } from '../src/services/voting-service.js';
import { updateReputation } from '../src/services/reputation-engine.js';
import { redis } from '../src/redis/index.js';

describe('Voting & Reputation WebSocket Events', () => {
  let io: SocketIOServer;
  let httpServer: ReturnType<typeof createServer>;
  let port: number;

  function createClient(token?: string): ClientSocket {
    return ioc(`http://localhost:${port}`, {
      autoConnect: false,
      auth: token !== undefined ? { token } : {},
    });
  }

  function waitForEvent(socket: ClientSocket, event: string, timeout = 2000): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for event: ${event}`)), timeout);
      socket.once(event, (data: unknown) => {
        clearTimeout(timer);
        resolve(data);
      });
    });
  }

  beforeEach(async () => {
    // Reset all mocks
    vi.mocked(validateSession).mockReset().mockResolvedValue(true);
    vi.mocked(getAlias).mockReset().mockResolvedValue(3);
    vi.mocked(proposeChange).mockReset().mockResolvedValue({
      id: 'vote-123',
      roomId: 'room-1',
      proposedPrompt: { clauses: [{ content: 'New rule' }] },
      proposerAlias: 3,
      votes: new Map([[3, true]]),
      status: 'active',
      requiredApprovals: 3,
    });
    vi.mocked(castVote).mockReset().mockResolvedValue({ status: 'pending', currentVotes: 2 });
    vi.mocked(updateReputation).mockReset().mockResolvedValue(undefined);
    vi.mocked(redis.hget).mockReset().mockResolvedValue(null);
    vi.mocked(redis.hgetall).mockReset().mockResolvedValue({});

    // Create fresh server
    httpServer = createServer();
    io = new SocketIOServer(httpServer, {
      cors: { origin: '*' },
    });

    // Register chat events first (handles auth + sets socket.data.sessionToken)
    registerChatEvents(io);
    // Then register voting/reputation events
    registerVotingReputationEvents(io);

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

  describe('propose-change', () => {
    it('should create a vote and broadcast vote-proposed to room', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Join room first so socket is in the room
      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const voteProposedPromise = waitForEvent(client, 'vote-proposed');

      const result = await new Promise<unknown>((resolve) => {
        client.emit('propose-change', {
          roomId: 'room-1',
          newPrompt: { clauses: [{ content: 'New rule' }] },
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: true, voteId: 'vote-123' });
      expect(proposeChange).toHaveBeenCalledWith('room-1', 3, { clauses: [{ content: 'New rule' }] });

      const proposed = await voteProposedPromise;
      expect(proposed).toEqual({
        voteId: 'vote-123',
        proposerAlias: 3,
        proposedPrompt: { clauses: [{ content: 'New rule' }] },
        status: 'active',
      });

      client.disconnect();
    });

    it('should return error if not a participant', async () => {
      vi.mocked(getAlias).mockResolvedValue(null);

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('propose-change', {
          roomId: 'room-1',
          newPrompt: { clauses: [{ content: 'New rule' }] },
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: false, error: 'Not a participant' });

      client.disconnect();
    });

    it('should return error for invalid prompt', async () => {
      vi.mocked(proposeChange).mockRejectedValue(new Error('Invalid system prompt'));

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('propose-change', {
          roomId: 'room-1',
          newPrompt: { clauses: [] },
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: false, error: 'Invalid system prompt' });

      client.disconnect();
    });
  });

  describe('cast-vote', () => {
    it('should cast vote and broadcast vote-update to room', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Join room first
      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const voteUpdatePromise = waitForEvent(client, 'vote-update');

      const result = await new Promise<unknown>((resolve) => {
        client.emit('cast-vote', {
          roomId: 'room-1',
          voteId: 'vote-123',
          inFavor: true,
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: true, result: { status: 'pending', currentVotes: 2 } });
      expect(castVote).toHaveBeenCalledWith('vote-123', 3, true);

      const update = await voteUpdatePromise;
      expect(update).toEqual({
        voteId: 'vote-123',
        result: { status: 'pending', currentVotes: 2 },
        voterAlias: 3,
      });

      client.disconnect();
    });

    it('should broadcast prompt-changed when vote is approved', async () => {
      vi.mocked(castVote).mockResolvedValue({
        status: 'approved',
        newPrompt: { clauses: [{ content: 'Approved rule' }] },
      });

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Join room first
      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const promptChangedPromise = waitForEvent(client, 'prompt-changed');

      client.emit('cast-vote', {
        roomId: 'room-1',
        voteId: 'vote-123',
        inFavor: true,
      }, () => {});

      const promptChanged = await promptChangedPromise;
      expect(promptChanged).toEqual({
        newPrompt: { clauses: [{ content: 'Approved rule' }] },
      });

      client.disconnect();
    });

    it('should return error if not a participant', async () => {
      vi.mocked(getAlias).mockResolvedValue(null);

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('cast-vote', {
          roomId: 'room-1',
          voteId: 'vote-123',
          inFavor: true,
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: false, error: 'Not a participant' });

      client.disconnect();
    });
  });

  describe('like-message', () => {
    it('should update target reputation and broadcast reputation-update', async () => {
      // Setup: current user is alias 3, target is alias 1
      vi.mocked(getAlias).mockResolvedValue(3);
      vi.mocked(redis.hgetall).mockResolvedValue({
        'target-session-token': '1',
        'valid-token': '3',
      });
      vi.mocked(redis.hget).mockResolvedValue('sub-topic-1');

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Join room first
      await new Promise<void>((resolve) => {
        client.emit('join-room', { roomId: 'room-1' }, () => resolve());
      });

      const reputationUpdatePromise = waitForEvent(client, 'reputation-update');

      const result = await new Promise<unknown>((resolve) => {
        client.emit('like-message', {
          roomId: 'room-1',
          targetAlias: 1,
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: true });
      expect(updateReputation).toHaveBeenCalledWith('target-session-token', {
        type: 'like_received',
        subTopicId: 'sub-topic-1',
      });

      const repUpdate = await reputationUpdatePromise;
      expect(repUpdate).toEqual({
        alias: 1,
        event: 'like_received',
      });

      client.disconnect();
    });

    it('should reject liking own messages', async () => {
      vi.mocked(getAlias).mockResolvedValue(3);

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('like-message', {
          roomId: 'room-1',
          targetAlias: 3,
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: false, error: 'Cannot like own messages' });

      client.disconnect();
    });

    it('should return error if not a participant', async () => {
      vi.mocked(getAlias).mockResolvedValue(null);

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('like-message', {
          roomId: 'room-1',
          targetAlias: 1,
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: false, error: 'Not a participant' });

      client.disconnect();
    });

    it('should return error if target alias not found', async () => {
      vi.mocked(getAlias).mockResolvedValue(3);
      vi.mocked(redis.hgetall).mockResolvedValue({
        'valid-token': '3',
      });

      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const result = await new Promise<unknown>((resolve) => {
        client.emit('like-message', {
          roomId: 'room-1',
          targetAlias: 5,
        }, (res: unknown) => resolve(res));
      });

      expect(result).toEqual({ success: false, error: 'Target user not found' });

      client.disconnect();
    });
  });
});
