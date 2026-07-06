import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock ioredis
vi.mock('ioredis', () => {
  const mockHset = vi.fn().mockResolvedValue(1);
  const mockExpire = vi.fn().mockResolvedValue(1);
  const mockExists = vi.fn().mockResolvedValue(0);
  const mockHget = vi.fn().mockResolvedValue(null);
  const mockHvals = vi.fn().mockResolvedValue([]);
  const mockHkeys = vi.fn().mockResolvedValue([]);
  const mockEval = vi.fn().mockResolvedValue('ok');
  const mockSrem = vi.fn().mockResolvedValue(1);
  const mockSismember = vi.fn().mockResolvedValue(0);
  const mockScard = vi.fn().mockResolvedValue(0);
  const mockSadd = vi.fn().mockResolvedValue(1);
  const mockSmembers = vi.fn().mockResolvedValue([]);
  const mockDel = vi.fn().mockResolvedValue(1);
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
    this.sismember = mockSismember;
    this.scard = mockScard;
    this.sadd = mockSadd;
    this.smembers = mockSmembers;
    this.del = mockDel;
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
  assignAlias: vi.fn().mockResolvedValue(3),
  getAlias: vi.fn().mockResolvedValue(null),
}));

// Mock baseline-assumptions (avoid filesystem writes in unit tests)
vi.mock('../src/services/baseline-assumptions.js', () => ({
  saveBaselineAssumptions: vi.fn().mockImplementation(async (roomId: string) => `${roomId}.json`),
  deleteBaselineAssumptions: vi.fn().mockResolvedValue(undefined),
}));

import {
  createRoom,
  joinRoom,
  leaveRoom,
  validateSystemPrompt,
  validateFounders,
  getActiveRooms,
  getRoomState,
} from '../src/services/chat-room-manager.js';
import type { PublicRoomState } from '../src/services/chat-room-manager.js';
import { redis } from '../src/redis/index.js';
import { REDIS_KEYS, serialize } from '../src/redis/index.js';
import { pool } from '../src/db/index.js';
import { assignAlias, getAlias } from '../src/services/session-manager.js';
import { deleteBaselineAssumptions } from '../src/services/baseline-assumptions.js';
import type { SystemPrompt, SessionToken } from '@omnis/shared';

// UUID v4 regex pattern
// UUID v4 regex pattern
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const mockedDeleteBaselineAssumptions = vi.mocked(deleteBaselineAssumptions);

function makeValidPrompt(clauseCount = 1): SystemPrompt {
  return {
    clauses: Array.from({ length: clauseCount }, (_, i) => ({
      content: `Clause ${i + 1} content`,
    })),
  };
}

function makeValidFounders(count = 2): SessionToken[] {
  return Array.from({ length: count }, (_, i) => `founder-token-${i + 1}`);
}

describe('validateSystemPrompt', () => {
  it('should accept a valid prompt with 1 clause', () => {
    const result = validateSystemPrompt(makeValidPrompt(1));
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('should accept a valid prompt with 5 clauses', () => {
    const result = validateSystemPrompt(makeValidPrompt(5));
    expect(result.valid).toBe(true);
  });

  it('should reject prompt with empty clauses array', () => {
    const result = validateSystemPrompt({ clauses: [] });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1-5 clauses');
  });

  it('should reject prompt with more than 5 clauses', () => {
    const result = validateSystemPrompt(makeValidPrompt(6));
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1-5 clauses');
  });

  it('should reject prompt with null/undefined clauses', () => {
    const result = validateSystemPrompt(null as unknown as SystemPrompt);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('clauses array');
  });

  it('should reject clause with more than 5 lines', () => {
    const result = validateSystemPrompt({
      clauses: [{ content: 'line1\nline2\nline3\nline4\nline5\nline6' }],
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('at most 5 lines');
  });

  it('should accept clause with exactly 5 lines', () => {
    const result = validateSystemPrompt({
      clauses: [{ content: 'line1\nline2\nline3\nline4\nline5' }],
    });
    expect(result.valid).toBe(true);
  });

  it('should reject clause with empty content', () => {
    const result = validateSystemPrompt({
      clauses: [{ content: '' }],
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('content string');
  });
});

describe('validateFounders', () => {
  it('should accept 1 founder', () => {
    const result = validateFounders(makeValidFounders(1));
    expect(result.valid).toBe(true);
  });

  it('should accept 5 founders', () => {
    const result = validateFounders(makeValidFounders(5));
    expect(result.valid).toBe(true);
  });

  it('should reject empty founders array', () => {
    const result = validateFounders([]);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1-5');
  });

  it('should reject more than 5 founders', () => {
    const result = validateFounders(makeValidFounders(6));
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1-5');
  });

  it('should reject null/undefined', () => {
    const result = validateFounders(null as unknown as SessionToken[]);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('array');
  });
});

describe('createRoom', () => {
  beforeEach(() => {
    vi.mocked(redis.hset).mockClear();
    vi.mocked(pool.query).mockClear();
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 1 } as never);
  });

  it('should return a Room object with a valid UUID id', async () => {
    const room = await createRoom('sub-topic-1', makeValidPrompt(2), makeValidFounders(2));

    expect(room.id).toMatch(UUID_V4_REGEX);
    expect(room.subTopicId).toBe('sub-topic-1');
    expect(room.systemPrompt).toEqual(makeValidPrompt(2));
    expect(room.participants).toEqual([]);
    expect(room.maxParticipants).toBe(5);
    expect(room.createdAt).toBeInstanceOf(Date);
    expect(room.founders).toEqual(makeValidFounders(2));
    expect(room.baselineAssumptionsId).toBe(`${room.id}.json`);
  });

  it('should throw when prompt has empty clauses array', async () => {
    await expect(
      createRoom('sub-topic-1', { clauses: [] }, makeValidFounders(2))
    ).rejects.toThrow('1-5 clauses');
  });

  it('should throw when prompt has more than 5 clauses', async () => {
    await expect(
      createRoom('sub-topic-1', makeValidPrompt(6), makeValidFounders(2))
    ).rejects.toThrow('1-5 clauses');
  });

  it('should throw when clause has more than 5 lines', async () => {
    const badPrompt: SystemPrompt = {
      clauses: [{ content: 'a\nb\nc\nd\ne\nf' }],
    };
    await expect(
      createRoom('sub-topic-1', badPrompt, makeValidFounders(2))
    ).rejects.toThrow('at most 5 lines');
  });

  it('should throw when founders array is empty', async () => {
    await expect(
      createRoom('sub-topic-1', makeValidPrompt(1), [])
    ).rejects.toThrow('1-5');
  });

  it('should throw when founders has more than 5 entries', async () => {
    await expect(
      createRoom('sub-topic-1', makeValidPrompt(1), makeValidFounders(6))
    ).rejects.toThrow('1-5');
  });

  it('should store room state in Redis', async () => {
    const founders = makeValidFounders(2);
    const prompt = makeValidPrompt(2);

    const room = await createRoom('sub-topic-1', prompt, founders);

    const expectedKey = REDIS_KEYS.room(room.id);
    expect(redis.hset).toHaveBeenCalledWith(expectedKey, {
      participants: serialize([]),
      systemPrompt: serialize(prompt),
      status: 'active',
      createdAt: expect.any(String),
      founders: serialize(founders),
      subTopicId: 'sub-topic-1',
      baselineAssumptionsId: `${room.id}.json`,
    });
  });

  it('should rollback assumptions file when PostgreSQL insert fails', async () => {
    vi.mocked(pool.query).mockRejectedValueOnce(new Error('DB insert failed'));

    await expect(
      createRoom('sub-topic-1', makeValidPrompt(1), makeValidFounders(1))
    ).rejects.toThrow('DB insert failed');

    expect(mockedDeleteBaselineAssumptions).toHaveBeenCalledWith(expect.stringMatching(/\.json$/));
  });

  it('should store metadata in PostgreSQL (INSERT into chat_rooms)', async () => {
    const prompt = makeValidPrompt(1);
    const room = await createRoom('sub-topic-1', prompt, makeValidFounders(2));

    // First call is the INSERT into chat_rooms
    const firstCall = vi.mocked(pool.query).mock.calls[0];
    expect(firstCall[0]).toContain('INSERT INTO chat_rooms');
    expect(firstCall[0]).toContain('baseline_assumptions_id');
    expect(firstCall[1]).toEqual([
      room.id,
      'sub-topic-1',
      JSON.stringify(prompt),
      0,
      'active',
      expect.any(Date),
      `${room.id}.json`,
    ]);
  });

  it('should NOT store founder tokens in any PostgreSQL query', async () => {
    const founders = ['secret-founder-token-1', 'secret-founder-token-2'];
    await createRoom('sub-topic-1', makeValidPrompt(1), founders);

    // Check ALL pool.query calls — none should contain founder tokens
    const allCalls = vi.mocked(pool.query).mock.calls;
    for (const call of allCalls) {
      const queryStr = String(call[0]);
      const params = call[1] as unknown[];

      // Query text should not contain tokens
      for (const token of founders) {
        expect(queryStr).not.toContain(token);
      }

      // Parameters should not contain tokens
      if (params) {
        for (const param of params) {
          const paramStr = JSON.stringify(param);
          for (const token of founders) {
            expect(paramStr).not.toContain(token);
          }
        }
      }
    }
  });

  it('should update sub_topics open_rooms count', async () => {
    await createRoom('sub-topic-1', makeValidPrompt(1), makeValidFounders(1));

    // Second call is the UPDATE sub_topics
    const secondCall = vi.mocked(pool.query).mock.calls[1];
    expect(secondCall[0]).toContain('UPDATE sub_topics');
    expect(secondCall[0]).toContain('open_rooms = open_rooms + 1');
    expect(secondCall[1]).toEqual(['sub-topic-1']);
  });
});

describe('joinRoom', () => {
  const testRoomId = 'test-room-123';
  const testSessionToken = 'session-token-abc';

  beforeEach(() => {
    vi.mocked(redis.eval).mockReset().mockResolvedValue('ok');
    vi.mocked(redis.hget).mockReset().mockResolvedValue(null);
    vi.mocked(redis.hset).mockReset().mockResolvedValue(1);
    vi.mocked(redis.srem).mockReset().mockResolvedValue(1);
    vi.mocked(pool.query).mockReset().mockResolvedValue({ rows: [], rowCount: 1 } as never);
    vi.mocked(assignAlias).mockReset().mockResolvedValue(3);
    vi.mocked(getAlias).mockReset().mockResolvedValue(null);
  });

  it('should return success with a valid alias when room has space', async () => {
    vi.mocked(redis.hget).mockResolvedValueOnce(serialize([])); // participants
    vi.mocked(redis.hget).mockResolvedValueOnce('sub-topic-1'); // subTopicId

    const result = await joinRoom(testRoomId, testSessionToken);

    expect(result).toEqual({ success: true, alias: 3 });
  });

  it('should return room_full when Lua returns room_full', async () => {
    vi.mocked(redis.eval).mockResolvedValue('room_full');

    const result = await joinRoom(testRoomId, testSessionToken);

    expect(result).toEqual({ success: false, reason: 'room_full' });
  });

  it('should return tab_limit_reached when Lua returns tab_limit_reached', async () => {
    vi.mocked(redis.eval).mockResolvedValue('tab_limit_reached');

    const result = await joinRoom(testRoomId, testSessionToken);

    expect(result).toEqual({ success: false, reason: 'tab_limit_reached' });
  });

  it('should use Redis Lua eval for atomic capacity check', async () => {
    vi.mocked(redis.hget).mockResolvedValueOnce(serialize([])); // participants
    vi.mocked(redis.hget).mockResolvedValueOnce('sub-topic-1'); // subTopicId

    await joinRoom(testRoomId, testSessionToken);

    expect(redis.eval).toHaveBeenCalledWith(
      expect.any(String), // Lua script
      2, // number of keys
      REDIS_KEYS.room(testRoomId),
      REDIS_KEYS.tabs(testSessionToken),
      testSessionToken,
      '5', // max participants
      '5', // max tabs
      testRoomId
    );
  });

  it('should add room to user tabs set atomically via Lua script', async () => {
    vi.mocked(redis.hget).mockResolvedValueOnce(serialize([])); // participants
    vi.mocked(redis.hget).mockResolvedValueOnce('sub-topic-1'); // subTopicId

    await joinRoom(testRoomId, testSessionToken);

    // The Lua script handles SADD internally; verify eval was called (atomicity)
    expect(redis.eval).toHaveBeenCalledTimes(1);
    const luaScript = vi.mocked(redis.eval).mock.calls[0][0] as string;
    expect(luaScript).toContain('SADD');
  });

  it('should update participants list in Redis room state after successful join', async () => {
    vi.mocked(redis.hget).mockResolvedValueOnce(serialize([1, 2])); // existing participants
    vi.mocked(redis.hget).mockResolvedValueOnce('sub-topic-1'); // subTopicId

    await joinRoom(testRoomId, testSessionToken);

    expect(redis.hset).toHaveBeenCalledWith(
      REDIS_KEYS.room(testRoomId),
      'participants',
      serialize([1, 2, 3]) // alias 3 appended
    );
  });

  it('should update participant_count in PostgreSQL after successful join', async () => {
    vi.mocked(redis.hget).mockResolvedValueOnce(serialize([1])); // existing participants
    vi.mocked(redis.hget).mockResolvedValueOnce('sub-topic-1'); // subTopicId

    await joinRoom(testRoomId, testSessionToken);

    const pgCalls = vi.mocked(pool.query).mock.calls;
    const updateCall = pgCalls.find(
      (call) => (call[0] as string).includes('UPDATE chat_rooms')
    );
    expect(updateCall).toBeDefined();
    expect(updateCall![1]).toEqual([2, testRoomId]); // [1] + alias = 2 participants
  });

  it('should return existing alias if user already joined (idempotent)', async () => {
    vi.mocked(redis.eval).mockResolvedValue('already_joined');
    vi.mocked(getAlias).mockResolvedValue(4);

    const result = await joinRoom(testRoomId, testSessionToken);

    expect(result).toEqual({ success: true, alias: 4 });
  });
});


describe('leaveRoom', () => {
  const testRoomId = 'test-room-456';
  const testSessionToken = 'session-token-leave';
  const testSubTopicId = 'sub-topic-leave-1';

  beforeEach(() => {
    vi.mocked(redis.hget).mockReset().mockResolvedValue(null);
    vi.mocked(redis.hset).mockReset().mockResolvedValue(1);
    vi.mocked(redis.srem).mockReset().mockResolvedValue(1);
    vi.mocked(pool.query).mockReset().mockResolvedValue({ rows: [], rowCount: 1 } as never);
    vi.mocked(getAlias).mockReset().mockResolvedValue(null);
  });

  it('should return roomClosed=false and subTopicId=null when room does not exist', async () => {
    // hget returns null for both subTopicId and participants
    vi.mocked(redis.hget).mockResolvedValue(null);

    const result = await leaveRoom(testRoomId, testSessionToken);

    expect(result).toEqual({ roomClosed: false, subTopicId: null });
  });

  it('should remove user from participants list when other users remain', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([2, 4])); // participants
    vi.mocked(getAlias).mockResolvedValue(2);

    await leaveRoom(testRoomId, testSessionToken);

    // Should update participants to only contain alias 4
    expect(redis.hset).toHaveBeenCalledWith(
      REDIS_KEYS.room(testRoomId),
      'participants',
      serialize([4])
    );
  });

  it('should remove room from user active tabs', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([2, 4])); // participants
    vi.mocked(getAlias).mockResolvedValue(2);

    await leaveRoom(testRoomId, testSessionToken);

    expect(redis.srem).toHaveBeenCalledWith(
      REDIS_KEYS.tabs(testSessionToken),
      testRoomId
    );
  });

  it('should decrement active_users in sub_topics', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([2, 4])); // participants
    vi.mocked(getAlias).mockResolvedValue(2);

    await leaveRoom(testRoomId, testSessionToken);

    const pgCalls = vi.mocked(pool.query).mock.calls;
    const activeUsersCall = pgCalls.find(
      (call) => (call[0] as string).includes('active_users') && (call[0] as string).includes('GREATEST')
    );
    expect(activeUsersCall).toBeDefined();
    expect(activeUsersCall![1]).toEqual([testSubTopicId]);
  });

  it('should return roomClosed=false when other participants remain', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([2, 4])); // participants
    vi.mocked(getAlias).mockResolvedValue(2);

    const result = await leaveRoom(testRoomId, testSessionToken);

    expect(result).toEqual({ roomClosed: false, subTopicId: testSubTopicId });
  });

  it('should return roomClosed=true when last user leaves', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([3])); // only participant
    vi.mocked(getAlias).mockResolvedValue(3);
    // Mock hkeys for cleanupRoomData (gets participant session tokens from aliases)
    vi.mocked(redis.hkeys).mockResolvedValue([]);

    const result = await leaveRoom(testRoomId, testSessionToken);

    expect(result).toEqual({ roomClosed: true, subTopicId: testSubTopicId });
  });

  it('should update chat_rooms status to closed when last user leaves', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([3])); // only participant
    vi.mocked(getAlias).mockResolvedValue(3);
    vi.mocked(redis.hkeys).mockResolvedValue([]);

    await leaveRoom(testRoomId, testSessionToken);

    const pgCalls = vi.mocked(pool.query).mock.calls;
    const closeCall = pgCalls.find(
      (call) => (call[0] as string).includes("status = 'closed'")
    );
    expect(closeCall).toBeDefined();
    expect(closeCall![0]).toContain('closed_at = NOW()');
    expect(closeCall![0]).toContain('participant_count = 0');
    expect(closeCall![1]).toEqual([testRoomId]);
  });

  it('should decrement open_rooms when room closes', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([3])); // only participant
    vi.mocked(getAlias).mockResolvedValue(3);
    vi.mocked(redis.hkeys).mockResolvedValue([]);

    await leaveRoom(testRoomId, testSessionToken);

    const pgCalls = vi.mocked(pool.query).mock.calls;
    const openRoomsCall = pgCalls.find(
      (call) => (call[0] as string).includes('open_rooms') && (call[0] as string).includes('GREATEST')
    );
    expect(openRoomsCall).toBeDefined();
    expect(openRoomsCall![1]).toEqual([testSubTopicId]);
  });

  it('should call cleanupRoomData when last user leaves', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([3])); // only participant
    vi.mocked(getAlias).mockResolvedValue(3);
    vi.mocked(redis.hkeys).mockResolvedValue(['session-token-1']);

    await leaveRoom(testRoomId, testSessionToken);

    // cleanupRoomData calls hkeys on aliases key
    expect(redis.hkeys).toHaveBeenCalledWith(REDIS_KEYS.aliases(testRoomId));

    // cleanupRoomData calls pipeline to delete room, messages, aliases keys
    expect(redis.pipeline).toHaveBeenCalled();
  });

  it('should update participant_count in PostgreSQL when user leaves but room stays open', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(testSubTopicId) // subTopicId
      .mockResolvedValueOnce(serialize([1, 2, 4])); // 3 participants
    vi.mocked(getAlias).mockResolvedValue(2);

    await leaveRoom(testRoomId, testSessionToken);

    const pgCalls = vi.mocked(pool.query).mock.calls;
    const countCall = pgCalls.find(
      (call) => (call[0] as string).includes('participant_count = $1') && (call[0] as string).includes('WHERE id = $2')
    );
    expect(countCall).toBeDefined();
    expect(countCall![1]).toEqual([2, testRoomId]); // 3 - 1 = 2 remaining
  });
});


describe('getActiveRooms', () => {
  const testSessionToken = 'session-token-active-rooms';

  beforeEach(() => {
    vi.mocked(redis.smembers).mockReset().mockResolvedValue([]);
  });

  it('should return an array of room IDs from Redis tabs set', async () => {
    vi.mocked(redis.smembers).mockResolvedValue(['room-1', 'room-2', 'room-3']);

    const rooms = await getActiveRooms(testSessionToken);

    expect(rooms).toEqual(['room-1', 'room-2', 'room-3']);
  });

  it('should return empty array when user has no active rooms', async () => {
    vi.mocked(redis.smembers).mockResolvedValue([]);

    const rooms = await getActiveRooms(testSessionToken);

    expect(rooms).toEqual([]);
  });

  it('should call redis.smembers with the correct tabs key', async () => {
    await getActiveRooms(testSessionToken);

    expect(redis.smembers).toHaveBeenCalledWith(REDIS_KEYS.tabs(testSessionToken));
  });
});

describe('getRoomState', () => {
  const testRoomId = 'room-state-test-123';

  beforeEach(() => {
    vi.mocked(redis.hget).mockReset().mockResolvedValue(null);
  });

  it('should return PublicRoomState with correct fields when room exists', async () => {
    const prompt = makeValidPrompt(2);
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(serialize([1, 3, 5]))        // participants
      .mockResolvedValueOnce(serialize(prompt))            // systemPrompt
      .mockResolvedValueOnce('active')                     // status
      .mockResolvedValueOnce('2024-01-01T00:00:00.000Z')  // createdAt
      .mockResolvedValueOnce('sub-topic-1')               // subTopicId
      .mockResolvedValueOnce('room-baseline.json');        // baselineAssumptionsId

    const state = await getRoomState(testRoomId);

    expect(state).not.toBeNull();
    expect(state!.id).toBe(testRoomId);
    expect(state!.subTopicId).toBe('sub-topic-1');
    expect(state!.systemPrompt).toEqual(prompt);
    expect(state!.participants).toEqual([1, 3, 5]);
    expect(state!.status).toBe('active');
    expect(state!.createdAt).toBe('2024-01-01T00:00:00.000Z');
    expect(state!.baselineAssumptionsId).toBe('room-baseline.json');
  });

  it('should return null when room does not exist (all hget return null)', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);

    const state = await getRoomState(testRoomId);

    expect(state).toBeNull();
  });

  it('should include participants as alias numbers only (NumericAlias[])', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(serialize([2, 4]))            // participants
      .mockResolvedValueOnce(serialize(makeValidPrompt(1))) // systemPrompt
      .mockResolvedValueOnce('voting')                     // status
      .mockResolvedValueOnce('2024-06-15T12:00:00.000Z')  // createdAt
      .mockResolvedValueOnce('sub-topic-2')               // subTopicId
      .mockResolvedValueOnce(null);                        // baselineAssumptionsId

    const state = await getRoomState(testRoomId);

    expect(state!.participants).toEqual([2, 4]);
    // Verify all entries are numbers
    for (const p of state!.participants) {
      expect(typeof p).toBe('number');
      expect(p).toBeGreaterThanOrEqual(1);
      expect(p).toBeLessThanOrEqual(5);
    }
  });

  it('should include systemPrompt deserialized from Redis', async () => {
    const prompt: SystemPrompt = {
      clauses: [
        { content: 'First clause content' },
        { content: 'Second clause\nwith multiple lines' },
        { content: 'Third clause' },
      ],
    };
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(serialize([1]))               // participants
      .mockResolvedValueOnce(serialize(prompt))            // systemPrompt
      .mockResolvedValueOnce('active')                     // status
      .mockResolvedValueOnce('2024-03-10T08:30:00.000Z')  // createdAt
      .mockResolvedValueOnce('sub-topic-3')               // subTopicId
      .mockResolvedValueOnce(null);                        // baselineAssumptionsId

    const state = await getRoomState(testRoomId);

    expect(state!.systemPrompt).toEqual(prompt);
    expect(state!.systemPrompt.clauses).toHaveLength(3);
    expect(state!.systemPrompt.clauses[1].content).toBe('Second clause\nwith multiple lines');
  });

  it('should NOT include founders or session tokens in the returned object', async () => {
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(serialize([1, 3]))            // participants
      .mockResolvedValueOnce(serialize(makeValidPrompt(1))) // systemPrompt
      .mockResolvedValueOnce('active')                     // status
      .mockResolvedValueOnce('2024-01-01T00:00:00.000Z')  // createdAt
      .mockResolvedValueOnce('sub-topic-1')               // subTopicId
      .mockResolvedValueOnce(null);                        // baselineAssumptionsId

    const state = await getRoomState(testRoomId);

    expect(state).not.toHaveProperty('founders');
    expect(state).not.toHaveProperty('sessionTokens');
    expect(state).not.toHaveProperty('aliases');
    expect(state).not.toHaveProperty('maxParticipants');
  });

  it('should NOT expose any session tokens in the returned state', async () => {
    // Mock room with founders in Redis (but getRoomState should NOT return them)
    vi.mocked(redis.hget)
      .mockResolvedValueOnce(serialize([1, 3]))            // participants
      .mockResolvedValueOnce(serialize(makeValidPrompt(1))) // systemPrompt
      .mockResolvedValueOnce('active')                     // status
      .mockResolvedValueOnce('2024-01-01T00:00:00.000Z')  // createdAt
      .mockResolvedValueOnce('sub-topic-1')               // subTopicId
      .mockResolvedValueOnce(null);                        // baselineAssumptionsId

    const state = await getRoomState(testRoomId);

    // Stringify the entire response and verify no session token patterns
    const stateStr = JSON.stringify(state);
    expect(stateStr).not.toContain('founder');
    expect(stateStr).not.toContain('session');
    expect(stateStr).not.toContain('token');

    // Verify fields explicitly
    expect(state).not.toHaveProperty('founders');
    expect(state).not.toHaveProperty('sessionTokens');
    expect(state).not.toHaveProperty('aliases'); // the mapping hash
  });
});
