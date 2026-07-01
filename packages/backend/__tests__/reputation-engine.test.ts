import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock fns declared inside the factory since vi.mock is hoisted
vi.mock('ioredis', () => {
  const mockHincrby = vi.fn().mockResolvedValue(1);
  const mockHincrbyfloat = vi.fn().mockResolvedValue('2.0');
  const mockHget = vi.fn().mockResolvedValue(null);
  const mockHset = vi.fn().mockResolvedValue(1);
  const mockOn = vi.fn();

  const RedisMock = vi.fn(function (this: Record<string, unknown>) {
    this.hincrby = mockHincrby;
    this.hincrbyfloat = mockHincrbyfloat;
    this.hget = mockHget;
    this.hset = mockHset;
    this.on = mockOn;
  }) as unknown;

  return { default: RedisMock };
});

vi.mock('pg', () => {
  const mockQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
  const MockPool = vi.fn(function (this: Record<string, unknown>) {
    this.query = mockQuery;
  }) as unknown;
  return { default: { Pool: MockPool } };
});

import { hashSessionToken, updateReputation, calculateReputation, getSubTopicReputation, getReputationBreakdown, SCORE_WEIGHTS, MAX_SCORE, DOMAIN_COLORS } from '../src/services/reputation-engine.js';
import { redis } from '../src/redis/index.js';
import { pool } from '../src/db/index.js';

describe('hashSessionToken', () => {
  it('should return a 64-char hex string (SHA-256)', () => {
    const hash = hashSessionToken('test-token');
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('should return consistent hash for same input', () => {
    const hash1 = hashSessionToken('same-token');
    const hash2 = hashSessionToken('same-token');
    expect(hash1).toBe(hash2);
  });

  it('should return different hash for different input', () => {
    const hash1 = hashSessionToken('token-a');
    const hash2 = hashSessionToken('token-b');
    expect(hash1).not.toBe(hash2);
  });
});

describe('updateReputation', () => {
  beforeEach(() => {
    vi.mocked(redis.hincrby).mockClear();
    vi.mocked(redis.hincrbyfloat).mockClear();
    vi.mocked(redis.hget).mockClear().mockResolvedValue(null);
    vi.mocked(redis.hset).mockClear();
    vi.mocked(pool.query).mockClear().mockResolvedValue({ rows: [], rowCount: 1 } as never);
  });

  it('should increment time_spent_minutes in Redis for time_spent event', async () => {
    await updateReputation('session-1', { type: 'time_spent', minutes: 10, subTopicId: 'topic-1' });

    expect(redis.hincrby).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'time_spent_minutes',
      10
    );
  });

  it('should increment likes_received in Redis for like_received event', async () => {
    await updateReputation('session-1', { type: 'like_received', subTopicId: 'topic-1' });

    expect(redis.hincrby).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'likes_received',
      1
    );
  });

  it('should increment votes_received in Redis for vote_received event', async () => {
    await updateReputation('session-1', { type: 'vote_received', subTopicId: 'topic-1' });

    expect(redis.hincrby).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'votes_received',
      1
    );
  });

  it('should increment prompts_approved in Redis for prompt_approved event', async () => {
    await updateReputation('session-1', { type: 'prompt_approved', subTopicId: 'topic-1' });

    expect(redis.hincrby).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'prompts_approved',
      1
    );
  });

  it('should add correct score increment for each event type', async () => {
    await updateReputation('s1', { type: 'time_spent', minutes: 5, subTopicId: 't1' });
    expect(redis.hincrbyfloat).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'score',
      5 * SCORE_WEIGHTS.time_spent_per_minute
    );

    vi.mocked(redis.hincrbyfloat).mockClear();
    await updateReputation('s1', { type: 'like_received', subTopicId: 't1' });
    expect(redis.hincrbyfloat).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'score',
      SCORE_WEIGHTS.like_received
    );

    vi.mocked(redis.hincrbyfloat).mockClear();
    await updateReputation('s1', { type: 'vote_received', subTopicId: 't1' });
    expect(redis.hincrbyfloat).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'score',
      SCORE_WEIGHTS.vote_received
    );

    vi.mocked(redis.hincrbyfloat).mockClear();
    await updateReputation('s1', { type: 'prompt_approved', subTopicId: 't1' });
    expect(redis.hincrbyfloat).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'score',
      SCORE_WEIGHTS.prompt_approved
    );
  });

  it('should cap score at 100 (MAX_SCORE)', async () => {
    // Simulate score exceeding MAX_SCORE
    vi.mocked(redis.hget).mockResolvedValue('105.5');

    await updateReputation('s1', { type: 'like_received', subTopicId: 't1' });

    expect(redis.hset).toHaveBeenCalledWith(
      expect.stringContaining('reputation:'),
      'score',
      MAX_SCORE.toString()
    );
  });

  it('should use session_hash (not raw token) for Redis key', async () => {
    const rawToken = 'my-secret-session-token';
    await updateReputation(rawToken, { type: 'like_received', subTopicId: 't1' });

    // The Redis key should contain the hash, NOT the raw token
    const hincrbyCall = vi.mocked(redis.hincrby).mock.calls[0];
    const keyUsed = hincrbyCall[0] as string;

    expect(keyUsed).not.toContain(rawToken);
    expect(keyUsed).toContain('reputation:');
    // Key should contain a 64-char hex hash
    const hashPart = keyUsed.split(':')[1];
    expect(hashPart).toMatch(/^[0-9a-f]{64}$/);
  });

  it('should call PostgreSQL asynchronously (fire-and-forget)', async () => {
    await updateReputation('s1', { type: 'like_received', subTopicId: 't1' });

    // Allow microtask queue to flush (fire-and-forget pattern)
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO reputation'),
      expect.any(Array)
    );
  });

  it('should NOT store individual vote/like history (only counters)', async () => {
    await updateReputation('s1', { type: 'like_received', subTopicId: 't1' });
    await updateReputation('s1', { type: 'vote_received', subTopicId: 't1' });

    // Verify only hincrby (counter increment) is called — no lpush, sadd, etc.
    const allCalls = vi.mocked(redis.hincrby).mock.calls;
    for (const call of allCalls) {
      const field = call[1] as string;
      // Only aggregated counter fields should be stored
      expect(['likes_received', 'votes_received', 'prompts_approved', 'time_spent_minutes']).toContain(field);
    }
  });

  it('should NOT store the raw session token anywhere', async () => {
    const rawToken = 'sensitive-session-token-12345';
    await updateReputation(rawToken, { type: 'like_received', subTopicId: 't1' });

    // Allow async DB call to flush
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Check Redis calls don't contain raw token
    const allHincrby = vi.mocked(redis.hincrby).mock.calls;
    for (const call of allHincrby) {
      expect(JSON.stringify(call)).not.toContain(rawToken);
    }

    // Check PostgreSQL calls don't contain raw token
    const allDbCalls = vi.mocked(pool.query).mock.calls;
    for (const call of allDbCalls) {
      expect(JSON.stringify(call)).not.toContain(rawToken);
    }
  });
});


describe('calculateReputation', () => {
  beforeEach(() => {
    vi.mocked(pool.query).mockClear();
  });

  it('should return ReputationProfile with 5 stars', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);
    const profile = await calculateReputation('token-1');
    expect(profile.stars).toHaveLength(5);
  });

  it('should return correct domain colors for each star', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);
    const profile = await calculateReputation('token-1');
    const colors = profile.stars.map(s => s.color);
    expect(colors).toContain('#e53e3e'); // geopolitics red
    expect(colors).toContain('#3182ce'); // medicine blue
    expect(colors).toContain('#38a169'); // economics green
  });

  it('should calculate intensity as score/100 (linear mapping)', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [{ super_topic_id: 'a1000000-0000-0000-0000-000000000001', total_score: '50' }],
      rowCount: 1,
    } as never);

    const profile = await calculateReputation('token-1');
    const geoStar = profile.stars.find(s => s.domain === 'גיאופוליטיקה');
    expect(geoStar?.intensity).toBe(0.5);
    expect(geoStar?.score).toBe(50);
  });

  it('should NOT include session_hash in the returned profile', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);
    const profile = await calculateReputation('secret-token');
    const profileStr = JSON.stringify(profile);
    expect(profileStr).not.toContain('secret-token');
    expect(profileStr).not.toContain(hashSessionToken('secret-token'));
  });

  it('should cap overallScore at MAX_SCORE', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        { super_topic_id: 'a1000000-0000-0000-0000-000000000001', total_score: '200' },
      ],
      rowCount: 1,
    } as never);

    const profile = await calculateReputation('token-1');
    expect(profile.overallScore).toBeLessThanOrEqual(MAX_SCORE);
  });

  it('should return 0 scores when user has no reputation data', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);
    const profile = await calculateReputation('new-user');
    for (const star of profile.stars) {
      expect(star.score).toBe(0);
      expect(star.intensity).toBe(0);
    }
    expect(profile.overallScore).toBe(0);
  });
});

describe('getSubTopicReputation', () => {
  beforeEach(() => {
    vi.mocked(redis.hget).mockClear();
    vi.mocked(pool.query).mockClear();
  });

  it('should return SubTopicReputation from Redis cache', async () => {
    vi.mocked(redis.hget).mockResolvedValue('35.5');

    const rep = await getSubTopicReputation('token-1', 'topic-1');
    expect(rep.subTopicId).toBe('topic-1');
    expect(rep.score).toBe(35.5);
    expect(rep.starIntensity).toBeCloseTo(0.355);
  });

  it('should fallback to PostgreSQL when Redis cache is empty', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);
    vi.mocked(pool.query).mockResolvedValue({
      rows: [{ score: '42.0' }],
      rowCount: 1,
    } as never);

    const rep = await getSubTopicReputation('token-1', 'topic-1');
    expect(rep.score).toBe(42);
  });

  it('should return 0 score when no data exists', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const rep = await getSubTopicReputation('token-1', 'topic-1');
    expect(rep.score).toBe(0);
    expect(rep.starIntensity).toBe(0);
  });

  it('should NOT include session_hash in returned object', async () => {
    vi.mocked(redis.hget).mockResolvedValue('20');
    const rep = await getSubTopicReputation('my-secret-token', 'topic-1');
    const repStr = JSON.stringify(rep);
    expect(repStr).not.toContain('my-secret-token');
    expect(repStr).not.toContain(hashSessionToken('my-secret-token'));
  });

  it('should cap score at MAX_SCORE', async () => {
    vi.mocked(redis.hget).mockResolvedValue('150');
    const rep = await getSubTopicReputation('token-1', 'topic-1');
    expect(rep.score).toBeLessThanOrEqual(MAX_SCORE);
  });
});


describe('getReputationBreakdown', () => {
  beforeEach(() => {
    vi.mocked(pool.query).mockClear();
  });

  it('should return aggregated totals from PostgreSQL', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        { sub_topic_id: 'topic-1', score: '25', time_spent_minutes: '60', likes_received: '5', votes_received: '3', prompts_approved: '1' },
        { sub_topic_id: 'topic-2', score: '10', time_spent_minutes: '30', likes_received: '2', votes_received: '1', prompts_approved: '0' },
      ],
      rowCount: 2,
    } as never);

    const breakdown = await getReputationBreakdown('token-1');

    expect(breakdown.timeSpent).toBe(90);
    expect(breakdown.likesReceived).toBe(7);
    expect(breakdown.votesReceived).toBe(4);
    expect(breakdown.approvedPromptInitiatives).toBe(1);
  });

  it('should include bySubTopic map with per-topic scores', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        { sub_topic_id: 'topic-1', score: '40', time_spent_minutes: '20', likes_received: '3', votes_received: '2', prompts_approved: '0' },
      ],
      rowCount: 1,
    } as never);

    const breakdown = await getReputationBreakdown('token-1');

    expect(breakdown.bySubTopic.size).toBe(1);
    const topicRep = breakdown.bySubTopic.get('topic-1');
    expect(topicRep?.score).toBe(40);
    expect(topicRep?.starIntensity).toBe(0.4);
  });

  it('should return zero totals when user has no reputation', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const breakdown = await getReputationBreakdown('new-user');

    expect(breakdown.timeSpent).toBe(0);
    expect(breakdown.likesReceived).toBe(0);
    expect(breakdown.votesReceived).toBe(0);
    expect(breakdown.approvedPromptInitiatives).toBe(0);
    expect(breakdown.bySubTopic.size).toBe(0);
  });

  it('should NOT include session_hash in the returned breakdown', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const breakdown = await getReputationBreakdown('secret-token-xyz');

    // Convert Map to object for JSON serialization
    const breakdownObj = {
      ...breakdown,
      bySubTopic: Object.fromEntries(breakdown.bySubTopic),
    };
    const breakdownStr = JSON.stringify(breakdownObj);

    expect(breakdownStr).not.toContain('secret-token-xyz');
    expect(breakdownStr).not.toContain(hashSessionToken('secret-token-xyz'));
  });

  it('should NOT expose score weights or formula', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [{ sub_topic_id: 'topic-1', score: '25', time_spent_minutes: '60', likes_received: '5', votes_received: '3', prompts_approved: '1' }],
      rowCount: 1,
    } as never);

    const breakdown = await getReputationBreakdown('token-1');

    const breakdownObj = {
      ...breakdown,
      bySubTopic: Object.fromEntries(breakdown.bySubTopic),
    };
    const breakdownStr = JSON.stringify(breakdownObj);

    // Should not contain weight values or formulas
    expect(breakdownStr).not.toContain('weight');
    expect(breakdownStr).not.toContain('formula');
    expect(breakdownStr).not.toContain('0.1'); // time weight
  });

  it('should cap sub-topic scores at MAX_SCORE', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [{ sub_topic_id: 'topic-1', score: '150', time_spent_minutes: '0', likes_received: '0', votes_received: '0', prompts_approved: '0' }],
      rowCount: 1,
    } as never);

    const breakdown = await getReputationBreakdown('token-1');
    const topicRep = breakdown.bySubTopic.get('topic-1');
    expect(topicRep?.score).toBeLessThanOrEqual(MAX_SCORE);
  });
});
