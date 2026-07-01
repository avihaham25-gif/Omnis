import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock fns must be declared inside the factory since vi.mock is hoisted
vi.mock('ioredis', () => {
  const mockHset = vi.fn().mockResolvedValue(1);
  const mockExpire = vi.fn().mockResolvedValue(1);
  const mockExists = vi.fn().mockResolvedValue(0);
  const mockHget = vi.fn().mockResolvedValue(null);
  const mockHvals = vi.fn().mockResolvedValue([]);
  const mockOn = vi.fn();

  const RedisMock = vi.fn(function (this: Record<string, unknown>) {
    this.hset = mockHset;
    this.expire = mockExpire;
    this.exists = mockExists;
    this.hget = mockHget;
    this.hvals = mockHvals;
    this.on = mockOn;
  }) as unknown;

  return { default: RedisMock };
});

import { createSession, validateSession, assignAlias, getAlias } from '../src/services/session-manager.js';
import { redis } from '../src/redis/index.js';
import { REDIS_KEYS, REDIS_TTL } from '../src/redis/index.js';

// UUID v4 regex pattern
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('createSession', () => {
  beforeEach(() => {
    vi.mocked(redis.hset).mockClear();
    vi.mocked(redis.expire).mockClear();
    vi.mocked(redis.exists).mockClear();
  });

  it('should return a valid UUID v4 token', async () => {
    const token = await createSession();
    expect(token).toMatch(UUID_V4_REGEX);
  });

  it('should store session data in Redis with the correct key', async () => {
    const token = await createSession();
    const expectedKey = REDIS_KEYS.session(token);

    expect(redis.hset).toHaveBeenCalledWith(expectedKey, {
      createdAt: expect.any(String),
      lastActivity: expect.any(String),
    });
  });

  it('should set TTL to 24 hours (86400 seconds)', async () => {
    const token = await createSession();
    const expectedKey = REDIS_KEYS.session(token);

    expect(redis.expire).toHaveBeenCalledWith(expectedKey, REDIS_TTL.SESSION);
    expect(REDIS_TTL.SESSION).toBe(86400);
  });

  it('should store ONLY createdAt and lastActivity - NO PII fields', async () => {
    await createSession();

    // Get the actual data passed to hset
    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const storedData = hsetCall[1] as Record<string, unknown>;

    // Verify ONLY allowed fields exist
    const storedKeys = Object.keys(storedData);
    expect(storedKeys).toHaveLength(2);
    expect(storedKeys).toContain('createdAt');
    expect(storedKeys).toContain('lastActivity');

    // Explicitly verify NO PII fields
    expect(storedData).not.toHaveProperty('ip');
    expect(storedData).not.toHaveProperty('userAgent');
    expect(storedData).not.toHaveProperty('location');
    expect(storedData).not.toHaveProperty('email');
    expect(storedData).not.toHaveProperty('cookie');
  });

  it('should have no parameters (zero PII input)', () => {
    // The function signature accepts no arguments
    expect(createSession.length).toBe(0);
  });

  it('should store valid ISO timestamp strings', async () => {
    await createSession();

    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const storedData = hsetCall[1] as Record<string, string>;

    // Both timestamps should be valid ISO strings
    expect(new Date(storedData.createdAt).toISOString()).toBe(storedData.createdAt);
    expect(new Date(storedData.lastActivity).toISOString()).toBe(storedData.lastActivity);
  });

  it('should generate unique tokens on successive calls', async () => {
    const token1 = await createSession();
    const token2 = await createSession();

    expect(token1).not.toBe(token2);
  });
});


describe('validateSession', () => {
  beforeEach(() => {
    vi.mocked(redis.hset).mockClear();
    vi.mocked(redis.exists).mockClear();
  });

  it('should return true for an existing session', async () => {
    vi.mocked(redis.exists).mockResolvedValue(1);

    const result = await validateSession('some-valid-token');

    expect(result).toBe(true);
  });

  it('should return false for a non-existing/expired session', async () => {
    vi.mocked(redis.exists).mockResolvedValue(0);

    const result = await validateSession('expired-token');

    expect(result).toBe(false);
  });

  it('should update lastActivity when session exists', async () => {
    vi.mocked(redis.exists).mockResolvedValue(1);

    await validateSession('some-valid-token');

    const expectedKey = REDIS_KEYS.session('some-valid-token');
    expect(redis.hset).toHaveBeenCalledWith(expectedKey, 'lastActivity', expect.any(String));

    // Verify the lastActivity value is a valid ISO timestamp
    const hsetCall = vi.mocked(redis.hset).mock.calls[0];
    const lastActivityValue = hsetCall[2] as string;
    expect(new Date(lastActivityValue).toISOString()).toBe(lastActivityValue);
  });

  it('should NOT call hset when session does not exist', async () => {
    vi.mocked(redis.exists).mockResolvedValue(0);

    await validateSession('non-existent-token');

    expect(redis.hset).not.toHaveBeenCalled();
  });

  it('should accept ONLY a token parameter (no request/headers/IP)', () => {
    // The function signature accepts exactly 1 argument (the token)
    expect(validateSession.length).toBe(1);
  });
});


describe('assignAlias', () => {
  beforeEach(() => {
    vi.mocked(redis.hset).mockClear();
    vi.mocked(redis.hget).mockClear();
    vi.mocked(redis.hvals).mockClear();
  });

  it('should return a valid NumericAlias (1-5) for an empty room', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);
    vi.mocked(redis.hvals).mockResolvedValue([]);

    const alias = await assignAlias('session-token-1', 'room-1');

    expect(alias).toBeGreaterThanOrEqual(1);
    expect(alias).toBeLessThanOrEqual(5);
  });

  it('should return the same alias if called twice for the same session+room (idempotent)', async () => {
    // First call: no existing alias
    vi.mocked(redis.hget).mockResolvedValueOnce(null);
    vi.mocked(redis.hvals).mockResolvedValueOnce([]);

    const firstAlias = await assignAlias('session-token-1', 'room-1');

    // Second call: existing alias found
    vi.mocked(redis.hget).mockResolvedValueOnce(String(firstAlias));

    const secondAlias = await assignAlias('session-token-1', 'room-1');

    expect(secondAlias).toBe(firstAlias);
  });

  it('should return null when room is full (5 aliases taken)', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);
    vi.mocked(redis.hvals).mockResolvedValue(['1', '2', '3', '4', '5']);

    const alias = await assignAlias('new-session', 'full-room');

    expect(alias).toBeNull();
  });

  it('should store the alias in Redis hash aliases:{roomId}', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);
    vi.mocked(redis.hvals).mockResolvedValue([]);

    const alias = await assignAlias('session-token-1', 'room-1');

    expect(redis.hset).toHaveBeenCalledWith(
      REDIS_KEYS.aliases('room-1'),
      'session-token-1',
      String(alias)
    );
  });

  it('should pick from available aliases only (not already taken)', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);
    // Aliases 1, 3, and 5 are taken
    vi.mocked(redis.hvals).mockResolvedValue(['1', '3', '5']);

    const alias = await assignAlias('session-token-2', 'room-1');

    // Should be one of the available ones: 2 or 4
    expect([2, 4]).toContain(alias);
  });
});


describe('getAlias', () => {
  beforeEach(() => {
    vi.mocked(redis.hget).mockClear();
  });

  it('should return the alias number when session has an alias in the room', async () => {
    vi.mocked(redis.hget).mockResolvedValue('3');

    const alias = await getAlias('session-token-1', 'room-1');

    expect(alias).toBe(3);
    expect(redis.hget).toHaveBeenCalledWith(REDIS_KEYS.aliases('room-1'), 'session-token-1');
  });

  it('should return null when session has no alias in the room', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);

    const alias = await getAlias('unknown-session', 'room-1');

    expect(alias).toBeNull();
  });

  it('should return null for a different room (aliases are per-room)', async () => {
    // Session has alias in room-1 but not room-2
    vi.mocked(redis.hget).mockImplementation(async (key: string) => {
      if (key === REDIS_KEYS.aliases('room-1')) return '2';
      return null;
    });

    const aliasRoom2 = await getAlias('session-token-1', 'room-2');

    expect(aliasRoom2).toBeNull();
  });
});
