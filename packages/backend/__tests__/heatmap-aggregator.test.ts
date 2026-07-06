import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock pg - declare mock fn inside factory (vi.mock is hoisted)
vi.mock('pg', () => {
  const mockQueryFn = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
  const PoolMock = vi.fn(function (this: Record<string, unknown>) {
    this.query = mockQueryFn;
  }) as unknown;
  return { default: { Pool: PoolMock } };
});

// Mock ioredis
vi.mock('ioredis', () => {
  const mockHgetFn = vi.fn().mockResolvedValue(null);
  const mockHsetFn = vi.fn().mockResolvedValue(1);
  const mockPublishFn = vi.fn().mockResolvedValue(1);
  const mockOnFn = vi.fn();
  const mockPipelineFn = vi.fn(() => ({
    hset: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([]),
  }));
  const RedisMock = vi.fn(function (this: Record<string, unknown>) {
    this.hget = mockHgetFn;
    this.hset = mockHsetFn;
    this.publish = mockPublishFn;
    this.on = mockOnFn;
    this.pipeline = mockPipelineFn;
  }) as unknown;
  return { default: RedisMock };
});

import { getHeatmapState, updateFromReport, detectConsensusBreach, getSubTopicDetails, findMaxDisagreementRoom, PULSE_THRESHOLD, PULSE_DURATION_SECONDS } from '../src/services/heatmap-aggregator.js';
import { pool } from '../src/db/index.js';
import { redis } from '../src/redis/index.js';
import type { SummaryReport } from '@omnis/shared';

describe('getHeatmapState', () => {
  beforeEach(() => {
    vi.mocked(pool.query).mockReset();
    vi.mocked(redis.hget).mockReset().mockImplementation(async () => null);
  });

  it('should return HeatmapState with superTopics array', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const state = await getHeatmapState();

    expect(state).toHaveProperty('superTopics');
    expect(Array.isArray(state.superTopics)).toBe(true);
  });

  it('should group sub_topics under their super_topic', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Politics',
          sub_topic_id: 'sub-1',
          sub_topic_name: 'Elections',
          consensus_level: '0.6',
          active_users: '10',
          open_rooms: '3',
          is_pulsing: false,
        },
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Politics',
          sub_topic_id: 'sub-2',
          sub_topic_name: 'Legislation',
          consensus_level: '0.8',
          active_users: '5',
          open_rooms: '2',
          is_pulsing: false,
        },
        {
          super_topic_id: 'st-2',
          super_topic_name: 'Technology',
          sub_topic_id: 'sub-3',
          sub_topic_name: 'AI Ethics',
          consensus_level: '0.4',
          active_users: '20',
          open_rooms: '7',
          is_pulsing: true,
        },
      ],
      rowCount: 3,
    } as never);

    const state = await getHeatmapState();

    expect(state.superTopics).toHaveLength(2);

    const politics = state.superTopics.find(st => st.id === 'st-1');
    expect(politics).toBeDefined();
    expect(politics!.name).toBe('Politics');
    expect(politics!.subTopics).toHaveLength(2);

    const tech = state.superTopics.find(st => st.id === 'st-2');
    expect(tech).toBeDefined();
    expect(tech!.name).toBe('Technology');
    expect(tech!.subTopics).toHaveLength(1);
  });

  it('should calculate bubble size as activeUsers + openRooms', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Politics',
          sub_topic_id: 'sub-1',
          sub_topic_name: 'Elections',
          consensus_level: '0.5',
          active_users: '15',
          open_rooms: '4',
          is_pulsing: false,
        },
      ],
      rowCount: 1,
    } as never);

    const state = await getHeatmapState();
    const bubble = state.superTopics[0].subTopics[0];

    expect(bubble.size).toBe(19); // 15 + 4
    expect(bubble.activeUsers).toBe(15);
    expect(bubble.openRooms).toBe(4);
  });

  it('should clamp saturation to 0-1 range', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Topic A',
          sub_topic_id: 'sub-1',
          sub_topic_name: 'Sub A',
          consensus_level: '1.5', // above 1
          active_users: '5',
          open_rooms: '2',
          is_pulsing: false,
        },
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Topic A',
          sub_topic_id: 'sub-2',
          sub_topic_name: 'Sub B',
          consensus_level: '-0.3', // below 0
          active_users: '3',
          open_rooms: '1',
          is_pulsing: false,
        },
      ],
      rowCount: 2,
    } as never);

    const state = await getHeatmapState();
    const bubbles = state.superTopics[0].subTopics;

    expect(bubbles[0].saturation).toBe(1); // clamped to 1
    expect(bubbles[1].saturation).toBe(0); // clamped to 0
  });

  it('should prefer Redis live data over PostgreSQL when available', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Topic',
          sub_topic_id: 'sub-1',
          sub_topic_name: 'Sub',
          consensus_level: '0.5',
          active_users: '10',
          open_rooms: '3',
          is_pulsing: false,
        },
      ],
      rowCount: 1,
    } as never);

    // Redis returns more current data
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      switch (field) {
        case 'activeUsers': return '25';
        case 'openRooms': return '8';
        case 'consensus': return '0.9';
        case 'isPulsing': return 'true';
        default: return null;
      }
    });

    const state = await getHeatmapState();
    const bubble = state.superTopics[0].subTopics[0];

    expect(bubble.activeUsers).toBe(25); // from Redis, not PG's 10
    expect(bubble.openRooms).toBe(8);    // from Redis, not PG's 3
    expect(bubble.saturation).toBe(0.9); // from Redis, not PG's 0.5
    expect(bubble.isPulsing).toBe(true); // from Redis, not PG's false
    expect(bubble.size).toBe(33);        // 25 + 8
  });

  it('should fallback to PostgreSQL when Redis has no data', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Topic',
          sub_topic_id: 'sub-1',
          sub_topic_name: 'Sub',
          consensus_level: '0.7',
          active_users: '12',
          open_rooms: '4',
          is_pulsing: true,
        },
      ],
      rowCount: 1,
    } as never);

    // Redis returns null for all fields (no live data)
    vi.mocked(redis.hget).mockResolvedValue(null);

    const state = await getHeatmapState();
    const bubble = state.superTopics[0].subTopics[0];

    expect(bubble.activeUsers).toBe(12);
    expect(bubble.openRooms).toBe(4);
    expect(bubble.saturation).toBe(0.7);
    expect(bubble.isPulsing).toBe(true);
    expect(bubble.size).toBe(16); // 12 + 4
  });

  it('should NOT include any room IDs in the response', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Topic',
          sub_topic_id: 'sub-1',
          sub_topic_name: 'Sub',
          consensus_level: '0.5',
          active_users: '5',
          open_rooms: '2',
          is_pulsing: false,
        },
      ],
      rowCount: 1,
    } as never);

    const state = await getHeatmapState();
    const stateStr = JSON.stringify(state);

    expect(stateStr).not.toContain('roomId');
    expect(stateStr).not.toContain('room_id');
  });

  it('should NOT include any session tokens or user identifiers', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Topic',
          sub_topic_id: 'sub-1',
          sub_topic_name: 'Sub',
          consensus_level: '0.5',
          active_users: '5',
          open_rooms: '2',
          is_pulsing: false,
        },
      ],
      rowCount: 1,
    } as never);

    const state = await getHeatmapState();
    const stateStr = JSON.stringify(state);

    expect(stateStr).not.toContain('session');
    expect(stateStr).not.toContain('token');
    expect(stateStr).not.toContain('alias');
  });

  it('should return empty subTopics array for super_topic with no sub_topics', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [
        {
          super_topic_id: 'st-1',
          super_topic_name: 'Empty Topic',
          sub_topic_id: null,
          sub_topic_name: null,
          consensus_level: null,
          active_users: null,
          open_rooms: null,
          is_pulsing: null,
        },
      ],
      rowCount: 1,
    } as never);

    const state = await getHeatmapState();

    expect(state.superTopics).toHaveLength(1);
    expect(state.superTopics[0].name).toBe('Empty Topic');
    expect(state.superTopics[0].subTopics).toEqual([]);
  });
});

describe('updateFromReport', () => {
  const validReport: SummaryReport = {
    id: 'r-1',
    superTopicId: 'super-1',
    subTopicId: 'sub-1',
    dateRange: { start: new Date(), end: new Date() },
    duration: 30,
    participantCount: 3,
    participantRatings: [],
    conclusions: ['c1', 'c2', 'c3', 'c4', 'c5'],
    systemPromptLink: '/api/rooms/r-1/prompt',
    consensusLevel: 65,
    createdAt: new Date(),
    authorityRating: 5,
    discussionRating: 5,
    sourceLinks: [],
    assumptionsDocumentLink: null,
  };

  beforeEach(() => {
    vi.mocked(pool.query).mockReset().mockResolvedValue({ rows: [], rowCount: 1 } as never);
    vi.mocked(redis.hget).mockReset().mockImplementation(async () => null);
    vi.mocked(redis.pipeline).mockClear();
  });

  it('should update Redis via atomic pipeline', async () => {
    await updateFromReport(validReport);
    expect(redis.pipeline).toHaveBeenCalled();
    const pipe = vi.mocked(redis.pipeline).mock.results[0].value;
    expect(pipe.hset).toHaveBeenCalled();
    expect(pipe.exec).toHaveBeenCalled();
  });

  it('should clamp consensus to 0-1 range even with extreme input', async () => {
    await updateFromReport({ ...validReport, consensusLevel: 200 });
    const pipe = vi.mocked(redis.pipeline).mock.results[0].value;
    const consensusCall = pipe.hset.mock.calls.find(
      (c: unknown[]) => c[1] === 'consensus'
    );
    const value = parseFloat(consensusCall![2] as string);
    expect(value).toBeLessThanOrEqual(1);
    expect(value).toBeGreaterThanOrEqual(0);
  });

  it('should calculate weighted average (70% old + 30% new)', async () => {
    // Existing consensus = 0.8
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'consensus') return '0.8';
      if (field === 'activeUsers') return '10';
      if (field === 'openRooms') return '3';
      return null;
    });

    // New report consensus = 40/100 = 0.4
    await updateFromReport({ ...validReport, consensusLevel: 40 });

    const pipe = vi.mocked(redis.pipeline).mock.results[0].value;
    const consensusCall = pipe.hset.mock.calls.find(
      (c: unknown[]) => c[1] === 'consensus'
    );
    const value = parseFloat(consensusCall![2] as string);
    // Expected: 0.8 * 0.7 + 0.4 * 0.3 = 0.56 + 0.12 = 0.68
    expect(value).toBeCloseTo(0.68, 2);
  });

  it('should decrement openRooms (room closed)', async () => {
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'openRooms') return '5';
      return null;
    });

    await updateFromReport(validReport);

    const pipe = vi.mocked(redis.pipeline).mock.results[0].value;
    const roomsCall = pipe.hset.mock.calls.find(
      (c: unknown[]) => c[1] === 'openRooms'
    );
    expect(roomsCall![2]).toBe('4'); // 5 - 1 = 4
  });

  it('should never set openRooms or activeUsers below 0', async () => {
    vi.mocked(redis.hget).mockImplementation(async (_key: string, field: string) => {
      if (field === 'openRooms') return '0';
      if (field === 'activeUsers') return '1';
      return null;
    });

    await updateFromReport({ ...validReport, participantCount: 5 });

    const pipe = vi.mocked(redis.pipeline).mock.results[0].value;
    const roomsCall = pipe.hset.mock.calls.find(
      (c: unknown[]) => c[1] === 'openRooms'
    );
    const usersCall = pipe.hset.mock.calls.find(
      (c: unknown[]) => c[1] === 'activeUsers'
    );
    expect(parseInt(roomsCall![2] as string)).toBeGreaterThanOrEqual(0);
    expect(parseInt(usersCall![2] as string)).toBeGreaterThanOrEqual(0);
  });

  it('should update PostgreSQL with clamped values', async () => {
    await updateFromReport(validReport);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE sub_topics'),
      expect.arrayContaining(['sub-1'])
    );
  });

  it('should skip update for invalid report (empty subTopicId)', async () => {
    await updateFromReport({ ...validReport, subTopicId: '' });
    expect(redis.pipeline).not.toHaveBeenCalled();
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('should skip update for invalid report (NaN consensusLevel)', async () => {
    await updateFromReport({ ...validReport, consensusLevel: NaN });
    expect(redis.pipeline).not.toHaveBeenCalled();
  });

  it('should skip update for invalid report (participantCount <= 0)', async () => {
    await updateFromReport({ ...validReport, participantCount: 0 });
    expect(redis.pipeline).not.toHaveBeenCalled();
  });
});

describe('detectConsensusBreach', () => {
  beforeEach(() => {
    vi.mocked(redis.hget).mockReset().mockResolvedValue(null);
    vi.mocked(redis.hset).mockReset().mockResolvedValue(1 as never);
    vi.mocked(redis.publish).mockReset().mockResolvedValue(1 as never);
    vi.mocked(pool.query).mockReset().mockResolvedValue({ rows: [], rowCount: 1 } as never);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return true when consensus difference exceeds threshold', async () => {
    // Existing = 0.8, new = 50/100 = 0.5 → diff = 0.3 > 0.15
    vi.mocked(redis.hget).mockResolvedValue('0.8');

    const result = await detectConsensusBreach('sub-1', 50);
    expect(result).toBe(true);
  });

  it('should return false when consensus difference is below threshold', async () => {
    // Existing = 0.5, new = 55/100 = 0.55 → diff = 0.05 < 0.15
    vi.mocked(redis.hget).mockResolvedValue('0.5');

    const result = await detectConsensusBreach('sub-1', 55);
    expect(result).toBe(false);
  });

  it('should set isPulsing=true in Redis when pulse triggered', async () => {
    vi.mocked(redis.hget).mockResolvedValue('0.8');

    await detectConsensusBreach('sub-1', 40); // diff = 0.4 > 0.15

    expect(redis.hset).toHaveBeenCalledWith(
      'heatmap:sub-1',
      'isPulsing',
      'true'
    );
  });

  it('should update PostgreSQL is_pulsing when pulse triggered', async () => {
    vi.mocked(redis.hget).mockResolvedValue('0.8');

    await detectConsensusBreach('sub-1', 40);

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('is_pulsing = TRUE'),
      ['sub-1']
    );
  });

  it('should publish heatmap-pulse event via Redis Pub/Sub', async () => {
    vi.mocked(redis.hget).mockResolvedValue('0.7');

    await detectConsensusBreach('sub-1', 30); // diff = 0.4 > 0.15

    expect(redis.publish).toHaveBeenCalledWith(
      'heatmap-pulse',
      expect.stringContaining('sub-1')
    );
  });

  it('should auto-expire pulse after PULSE_DURATION_SECONDS', async () => {
    vi.mocked(redis.hget).mockResolvedValue('0.8');

    await detectConsensusBreach('sub-1', 40);

    // Clear the mocks to isolate the timer callback calls
    vi.mocked(redis.hset).mockClear();
    vi.mocked(pool.query).mockClear();

    // Advance time past the duration and flush async timers
    await vi.advanceTimersByTimeAsync(PULSE_DURATION_SECONDS * 1000 + 1000);

    // After expiry, isPulsing should be set to false
    expect(redis.hset).toHaveBeenCalledWith(
      'heatmap:sub-1',
      'isPulsing',
      'false'
    );
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('is_pulsing = FALSE'),
      ['sub-1']
    );
  });

  it('should NOT trigger pulse for invalid subTopicId', async () => {
    const result = await detectConsensusBreach('', 50);
    expect(result).toBe(false);
    expect(redis.hset).not.toHaveBeenCalled();
  });

  it('should NOT trigger pulse for NaN consensus', async () => {
    const result = await detectConsensusBreach('sub-1', NaN);
    expect(result).toBe(false);
  });

  it('should use default 0.5 consensus when no existing data in Redis', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);

    // New = 80/100 = 0.8, existing defaults to 0.5, diff = 0.3 > 0.15
    const result = await detectConsensusBreach('sub-1', 80);
    expect(result).toBe(true);
  });
});


describe('getSubTopicDetails', () => {
  beforeEach(() => {
    vi.mocked(redis.hget).mockReset().mockImplementation(async () => null);
    vi.mocked(pool.query).mockReset().mockResolvedValue({ rows: [], rowCount: 0 } as never);
  });

  it('should return SubTopicHoverInfo with consensus from Redis', async () => {
    vi.mocked(redis.hget).mockResolvedValue('0.72');
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ count: '3' }], rowCount: 1 } as never) // high-rated users
      .mockResolvedValueOnce({ rows: [{ id: 'room-42' }], rowCount: 1 } as never); // max disagreement room

    const details = await getSubTopicDetails('sub-1');

    expect(details.consensusPercentage).toBe(72);
    expect(details.highRatedActiveUsers).toBe(3);
    expect(details.maxDisagreementRoomId).toBe('room-42');
  });

  it('should fallback to PostgreSQL for consensus when Redis has no data', async () => {
    vi.mocked(redis.hget).mockResolvedValue(null);
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ consensus_level: '0.65' }], rowCount: 1 } as never) // PG consensus
      .mockResolvedValueOnce({ rows: [{ count: '0' }], rowCount: 1 } as never) // high-rated
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never); // no rooms

    const details = await getSubTopicDetails('sub-1');

    expect(details.consensusPercentage).toBe(65);
  });

  it('should clamp consensusPercentage to 0-100', async () => {
    vi.mocked(redis.hget).mockResolvedValue('1.5'); // above 1 → 150%
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ count: '0' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const details = await getSubTopicDetails('sub-1');
    expect(details.consensusPercentage).toBeLessThanOrEqual(100);
  });

  it('should return null for maxDisagreementRoomId when no active rooms', async () => {
    vi.mocked(redis.hget).mockResolvedValue('0.5');
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ count: '2' }], rowCount: 1 } as never) // high-rated
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never); // no active rooms

    const details = await getSubTopicDetails('sub-1');
    expect(details.maxDisagreementRoomId).toBeNull();
  });

  it('should NOT include any session/token info in returned object', async () => {
    vi.mocked(redis.hget).mockResolvedValue('0.5');
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ count: '1' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [{ id: 'room-1' }], rowCount: 1 } as never);

    const details = await getSubTopicDetails('sub-1');
    const detailsStr = JSON.stringify(details);
    expect(detailsStr).not.toContain('session');
    expect(detailsStr).not.toContain('token');
  });
});

describe('findMaxDisagreementRoom', () => {
  beforeEach(() => {
    vi.mocked(pool.query).mockReset();
  });

  it('should return roomId of the most active room in the sub-topic', async () => {
    vi.mocked(pool.query).mockResolvedValue({
      rows: [{ id: 'room-with-most-participants' }],
      rowCount: 1,
    } as never);

    const roomId = await findMaxDisagreementRoom('sub-1');
    expect(roomId).toBe('room-with-most-participants');
  });

  it('should return null when no active rooms exist', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const roomId = await findMaxDisagreementRoom('sub-1');
    expect(roomId).toBeNull();
  });

  it('should query only active rooms for the specific sub-topic (efficient)', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);

    await findMaxDisagreementRoom('sub-1');

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("status = 'active'"),
      ['sub-1']
    );
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('sub_topic_id = $1'),
      expect.anything()
    );
  });

  it('should use LIMIT 1 for efficiency (not fetching all rooms)', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [], rowCount: 0 } as never);

    await findMaxDisagreementRoom('sub-1');

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('LIMIT 1'),
      expect.anything()
    );
  });
});
