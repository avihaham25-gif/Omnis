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

// Mock session-manager (required by chat-room-manager)
vi.mock('../src/services/session-manager.js', () => ({
  assignAlias: vi.fn().mockResolvedValue(3),
  getAlias: vi.fn().mockResolvedValue(null),
}));

import { proposeChange, castVote, getVoteStatus } from '../src/services/voting-service.js';
import { redis } from '../src/redis/index.js';
import { REDIS_KEYS, REDIS_TTL, serialize } from '../src/redis/index.js';
import type { SystemPrompt, NumericAlias } from '@omnis/shared';

// UUID v4 regex pattern
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function makeValidPrompt(clauseCount = 1): SystemPrompt {
  return {
    clauses: Array.from({ length: clauseCount }, (_, i) => ({
      content: `Clause ${i + 1} content`,
    })),
  };
}

describe('proposeChange', () => {
  beforeEach(() => {
    vi.mocked(redis.hset).mockClear();
    vi.mocked(redis.expire).mockClear();
  });

  it('should return a Vote object with a valid UUID id', async () => {
    const vote = await proposeChange('room-1', 3, makeValidPrompt(2));

    expect(vote.id).toMatch(UUID_V4_REGEX);
  });

  it('should store the vote in Redis with correct key pattern (vote:{voteId})', async () => {
    const vote = await proposeChange('room-1', 2, makeValidPrompt(1));

    const expectedKey = REDIS_KEYS.vote(vote.id);
    expect(redis.hset).toHaveBeenCalledWith(expectedKey, expect.any(Object));
  });

  it('should set TTL of 5 minutes (300 seconds) on the vote', async () => {
    const vote = await proposeChange('room-1', 1, makeValidPrompt(1));

    const expectedKey = REDIS_KEYS.vote(vote.id);
    expect(redis.expire).toHaveBeenCalledWith(expectedKey, REDIS_TTL.VOTE);
    expect(REDIS_TTL.VOTE).toBe(300);
  });

  it('should store proposerAlias as a number string (NOT a session token)', async () => {
    await proposeChange('room-1', 4, makeValidPrompt(1));

    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const storedData = hsetCall[1] as Record<string, string>;

    expect(storedData.proposerAlias).toBe('4');
  });

  it('should automatically include proposer in votesFor', async () => {
    const vote = await proposeChange('room-1', 3, makeValidPrompt(1));

    // Check the returned Vote object
    expect(vote.votes.get(3)).toBe(true);
    expect(vote.votes.size).toBe(1);

    // Check what was stored in Redis
    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const storedData = hsetCall[1] as Record<string, string>;
    expect(storedData.votesFor).toBe(serialize([3]));
  });

  it('should set initial status to active', async () => {
    const vote = await proposeChange('room-1', 2, makeValidPrompt(1));

    expect(vote.status).toBe('active');

    // Check stored in Redis
    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const storedData = hsetCall[1] as Record<string, string>;
    expect(storedData.status).toBe('active');
  });

  it('should throw when proposed prompt is invalid (empty clauses)', async () => {
    await expect(
      proposeChange('room-1', 3, { clauses: [] })
    ).rejects.toThrow('1-5 clauses');
  });

  it('should throw when proposed prompt has more than 5 clauses', async () => {
    await expect(
      proposeChange('room-1', 3, makeValidPrompt(6))
    ).rejects.toThrow('1-5 clauses');
  });

  it('should NOT store any session tokens in the vote hash', async () => {
    await proposeChange('room-1', 3, makeValidPrompt(2));

    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const storedData = hsetCall[1] as Record<string, string>;

    // Stringify all values and check for UUID-like patterns that could be tokens
    const allValues = Object.values(storedData).join(' ');
    // roomId is 'room-1' in tests so no UUID there
    expect(allValues).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/
    );

    // Verify no field is named with 'token' or 'session'
    const fieldNames = Object.keys(storedData);
    for (const field of fieldNames) {
      expect(field.toLowerCase()).not.toContain('token');
      expect(field.toLowerCase()).not.toContain('session');
    }
  });

  it('should store votesAgainst as empty array initially', async () => {
    await proposeChange('room-1', 5, makeValidPrompt(1));

    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const storedData = hsetCall[1] as Record<string, string>;

    expect(storedData.votesAgainst).toBe(serialize([]));
  });
});


describe('castVote', () => {
  beforeEach(() => {
    vi.mocked(redis.eval).mockClear();
    vi.mocked(redis.hget).mockClear();
    vi.mocked(redis.hset).mockClear();
  });

  it('should return pending when vote does not reach threshold yet', async () => {
    vi.mocked(redis.eval).mockResolvedValue('pending:2');

    const result = await castVote('vote-123', 2 as NumericAlias, true);

    expect(result).toEqual({ status: 'pending', currentVotes: 2 });
  });

  it('should return approved with newPrompt when 3+ vote in favor', async () => {
    const proposedPrompt: SystemPrompt = {
      clauses: [{ content: 'New rule for discussion' }],
    };

    vi.mocked(redis.eval).mockResolvedValue('approved:3');
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'proposedPrompt') return serialize(proposedPrompt);
      if (field === 'roomId') return 'room-1';
      return null;
    });

    const result = await castVote('vote-123', 4 as NumericAlias, true);

    expect(result).toEqual({ status: 'approved', newPrompt: proposedPrompt });
  });

  it('should return rejected when it is impossible to reach 3 approvals', async () => {
    vi.mocked(redis.eval).mockResolvedValue('rejected:3');

    const result = await castVote('vote-123', 5 as NumericAlias, false);

    expect(result).toEqual({ status: 'rejected' });
  });

  it('should return current state for already_voted (duplicate prevention)', async () => {
    vi.mocked(redis.eval).mockResolvedValue('already_voted');
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'status') return 'active';
      if (field === 'votesFor') return serialize([1, 2]);
      if (field === 'proposedPrompt') return serialize({ clauses: [{ content: 'test' }] });
      return null;
    });

    const result = await castVote('vote-123', 2 as NumericAlias, true);

    expect(result).toEqual({ status: 'pending', currentVotes: 2 });
  });

  it('should return rejected for expired votes', async () => {
    vi.mocked(redis.eval).mockResolvedValue('vote_expired');

    const result = await castVote('vote-123', 3 as NumericAlias, true);

    expect(result).toEqual({ status: 'rejected' });
  });

  it('should use Redis Lua eval for atomic operation', async () => {
    vi.mocked(redis.eval).mockResolvedValue('pending:1');

    await castVote('vote-123', 2 as NumericAlias, true);

    expect(redis.eval).toHaveBeenCalledTimes(1);
    expect(redis.eval).toHaveBeenCalledWith(
      expect.any(String), // Lua script
      1, // number of keys
      REDIS_KEYS.vote('vote-123'), // KEYS[1]
      '2', // voterAlias as string
      'true', // inFavor
      '3', // requiredApprovals
      '5' // maxParticipants
    );
  });

  it('should update room systemPrompt in Redis when vote is approved', async () => {
    const proposedPrompt: SystemPrompt = {
      clauses: [{ content: 'Updated rule' }],
    };

    vi.mocked(redis.eval).mockResolvedValue('approved:3');
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'proposedPrompt') return serialize(proposedPrompt);
      if (field === 'roomId') return 'room-42';
      return null;
    });

    await castVote('vote-123', 3 as NumericAlias, true);

    expect(redis.hset).toHaveBeenCalledWith(
      REDIS_KEYS.room('room-42'),
      'systemPrompt',
      serialize(proposedPrompt)
    );
  });

  it('should pass voterAlias as string number (not token)', async () => {
    vi.mocked(redis.eval).mockResolvedValue('pending:1');

    await castVote('vote-123', 4 as NumericAlias, false);

    const evalCall = vi.mocked(redis.eval).mock.calls[0];
    // ARGV[1] is the 4th argument (after script, numKeys, key)
    expect(evalCall[3]).toBe('4');
    // Verify it's a numeric string, not a UUID/token
    expect(evalCall[3]).toMatch(/^[1-5]$/);
  });
});

describe('getVoteStatus', () => {
  beforeEach(() => {
    vi.mocked(redis.hget).mockClear();
  });

  it('should return pending with currentVotes for active vote', async () => {
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'status') return 'active';
      if (field === 'votesFor') return serialize([1, 3]);
      if (field === 'proposedPrompt') return serialize({ clauses: [{ content: 'test' }] });
      return null;
    });

    const result = await getVoteStatus('vote-456');

    expect(result).toEqual({ status: 'pending', currentVotes: 2 });
  });

  it('should return approved with newPrompt for approved vote', async () => {
    const prompt: SystemPrompt = { clauses: [{ content: 'Approved rule' }] };

    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'status') return 'approved';
      if (field === 'votesFor') return serialize([1, 2, 3]);
      if (field === 'proposedPrompt') return serialize(prompt);
      return null;
    });

    const result = await getVoteStatus('vote-456');

    expect(result).toEqual({ status: 'approved', newPrompt: prompt });
  });

  it('should return rejected for rejected/expired vote', async () => {
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'status') return 'rejected';
      if (field === 'votesFor') return serialize([1]);
      if (field === 'proposedPrompt') return null;
      return null;
    });

    const result = await getVoteStatus('vote-456');

    expect(result).toEqual({ status: 'rejected' });
  });
});
