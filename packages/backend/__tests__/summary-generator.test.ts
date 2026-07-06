import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ProcessedMessage, ParticipantInfo, SystemPrompt, SummaryReport } from '@omnis/shared';

// Mock OpenAI
const mockCreate = vi.hoisted(() => vi.fn());

vi.mock('openai', () => {
  function OpenAIMock() {
    return {
      chat: {
        completions: {
          create: mockCreate,
        },
      },
    };
  }
  return { default: OpenAIMock };
});

// Mock pg pool
const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../src/db/index.js', () => ({
  pool: {
    query: mockQuery,
  },
}));

// Mock uuid
vi.mock('uuid', () => ({
  v4: () => 'test-uuid-1234',
}));

// Mock Redis
const mockHgetall = vi.hoisted(() => vi.fn());
const mockHget = vi.hoisted(() => vi.fn());
const mockHset = vi.hoisted(() => vi.fn().mockResolvedValue(1));
const mockPublish = vi.hoisted(() => vi.fn().mockResolvedValue(1));

vi.mock('../src/redis/index.js', () => ({
  redis: { hgetall: mockHgetall, hget: mockHget, hset: mockHset, publish: mockPublish },
  REDIS_KEYS: {
    aliases: (roomId: string) => `aliases:${roomId}`,
    room: (roomId: string) => `room:${roomId}`,
    heatmap: (subTopicId: string) => `heatmap:${subTopicId}`,
  },
  serialize: (data: unknown) => JSON.stringify(data),
  deserialize: (json: string) => JSON.parse(json),
  cleanupRoomData: vi.fn(),
}));

// Mock reputation engine
const mockGetSubTopicReputation = vi.hoisted(() => vi.fn());

vi.mock('../src/services/reputation-engine.js', () => ({
  getSubTopicReputation: mockGetSubTopicReputation,
}));

import { generateReport, generateConclusions, estimateConsensus, buildParticipantInfo, calculateRoomDuration, intensityToStars, buildParticipantRatings, validateReportForHeatmap, triggerHeatmapUpdate, computeDiscussionRating, computeAuthorityRating } from '../src/services/summary-generator.js';

function mockOpenAIResponse(content: string) {
  return {
    choices: [{ message: { content } }],
  };
}

describe('generateReport', () => {
  const mockSystemPrompt: SystemPrompt = {
    clauses: [{ content: 'דיון על כלכלה ומדיניות' }],
  };

  const mockMessages: ProcessedMessage[] = [
    { content: 'נקודה מעניינת על המדיניות', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    { content: 'אני מסכים חלקית', senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
    { content: 'יש להתחשב גם בהיבט החברתי', senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
  ];

  const mockParticipants: ParticipantInfo[] = [
    { alias: 1, reputation: { subTopicId: 'sub-1', score: 80, starIntensity: 0.8 } },
    { alias: 2, reputation: { subTopicId: 'sub-1', score: 40, starIntensity: 0.4 } },
    { alias: 3, reputation: { subTopicId: 'sub-1', score: 60, starIntensity: 0.6 } },
  ];

  beforeEach(() => {
    mockCreate.mockClear();
    mockQuery.mockClear();
    mockQuery.mockResolvedValue({ rows: [] });
  });

  it('should return a SummaryReport with valid UUID id', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5',
      ]))
    );

    const startTime = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago
    const result = await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    expect(result.id).toBe('test-uuid-1234');
  });

  it('should calculate duration from startTime to now', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5',
      ]))
    );

    const startTime = new Date(Date.now() - 30 * 60 * 1000); // 30 minutes ago
    const result = await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    // Duration should be approximately 30 minutes (allow some flexibility due to test execution time)
    expect(result.duration).toBeGreaterThanOrEqual(29);
    expect(result.duration).toBeLessThanOrEqual(31);
  });

  it('should build participantRatings from participant info', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5',
      ]))
    );

    const startTime = new Date(Date.now() - 60000);
    const result = await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    expect(result.participantRatings).toEqual([
      { alias: 1, subTopicStars: 4 }, // 0.8 * 5 = 4
      { alias: 2, subTopicStars: 2 }, // 0.4 * 5 = 2
      { alias: 3, subTopicStars: 3 }, // 0.6 * 5 = 3
    ]);
  });

  it('should include 5-10 conclusions from AI', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5', 'מסקנה 6',
      ]))
    );

    const startTime = new Date(Date.now() - 60000);
    const result = await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    expect(result.conclusions.length).toBeGreaterThanOrEqual(5);
    expect(result.conclusions.length).toBeLessThanOrEqual(10);
  });

  it('should persist report to PostgreSQL', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5',
      ]))
    );

    const startTime = new Date(Date.now() - 60000);
    await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO summary_reports'),
      expect.arrayContaining(['test-uuid-1234', 'room-1', 'sub-1', 'super-1'])
    );
  });

  it('should include systemPromptLink', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5',
      ]))
    );

    const startTime = new Date(Date.now() - 60000);
    const result = await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    expect(result.systemPromptLink).toBe('/api/rooms/room-1/prompt');
  });

  it('should NOT include session tokens in the report', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5',
      ]))
    );

    const startTime = new Date(Date.now() - 60000);
    const result = await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    // Stringify the report and check for session/token references
    const reportStr = JSON.stringify(result);
    expect(reportStr).not.toContain('session');
    expect(reportStr).not.toContain('token');
  });

  it('should include all required SummaryReport fields', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify([
        'מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5',
      ]))
    );

    const startTime = new Date(Date.now() - 60000);
    const result = await generateReport('room-1', 'sub-1', 'super-1', mockMessages, mockParticipants, mockSystemPrompt, startTime);

    expect(result.id).toBeDefined();
    expect(result.superTopicId).toBe('super-1');
    expect(result.subTopicId).toBe('sub-1');
    expect(result.dateRange.start).toEqual(startTime);
    expect(result.dateRange.end).toBeInstanceOf(Date);
    expect(result.duration).toBeGreaterThanOrEqual(0);
    expect(result.participantCount).toBe(3);
    expect(result.participantRatings).toHaveLength(3);
    expect(result.conclusions.length).toBeGreaterThanOrEqual(5);
    expect(result.systemPromptLink).toBeDefined();
    expect(result.consensusLevel).toBeGreaterThanOrEqual(0);
    expect(result.consensusLevel).toBeLessThanOrEqual(100);
    expect(result.createdAt).toBeInstanceOf(Date);
  });
});

describe('generateConclusions', () => {
  const mockSystemPrompt: SystemPrompt = {
    clauses: [{ content: 'דיון על טכנולוגיה' }],
  };

  beforeEach(() => {
    mockCreate.mockClear();
  });

  it('should return conclusions array from OpenAI', async () => {
    const conclusions = ['מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5', 'מסקנה 6'];
    mockCreate.mockResolvedValue(mockOpenAIResponse(JSON.stringify(conclusions)));

    const messages: ProcessedMessage[] = [
      { content: 'הודעה 1', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ];

    const result = await generateConclusions(messages, mockSystemPrompt);
    expect(result).toEqual(conclusions);
  });

  it('should return fallback conclusions on AI error', async () => {
    mockCreate.mockRejectedValue(new Error('API error'));

    const messages: ProcessedMessage[] = [
      { content: 'הודעה 1', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ];

    const result = await generateConclusions(messages, mockSystemPrompt);
    expect(result).toHaveLength(5);
    expect(result[0]).toContain('מגוון עמדות');
  });

  it('should return minimum message when no messages provided', async () => {
    const result = await generateConclusions([], mockSystemPrompt);
    expect(result).toHaveLength(1);
    expect(result[0]).toContain('קצר מדי');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should filter out "filtered" messages before summarizing', async () => {
    const conclusions = ['מסקנה 1', 'מסקנה 2', 'מסקנה 3', 'מסקנה 4', 'מסקנה 5'];
    mockCreate.mockResolvedValue(mockOpenAIResponse(JSON.stringify(conclusions)));

    const messages: ProcessedMessage[] = [
      { content: 'good message', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: '', senderAlias: 2, processingType: 'filtered', timestamp: new Date() },
      { content: 'another good one', senderAlias: 3, processingType: 'rewritten', timestamp: new Date() },
    ];

    await generateConclusions(messages, mockSystemPrompt);

    // Check that the user message sent to AI does NOT contain the filtered message
    const userMsg = mockCreate.mock.calls[0][0].messages[1].content;
    expect(userMsg).toContain('[1]: good message');
    expect(userMsg).toContain('[3]: another good one');
    expect(userMsg).not.toContain('[2]');
  });

  it('should ensure minimum 5 conclusions', async () => {
    // AI returns only 3 conclusions
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify(['מסקנה 1', 'מסקנה 2', 'מסקנה 3']))
    );

    const messages: ProcessedMessage[] = [
      { content: 'הודעה', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ];

    const result = await generateConclusions(messages, mockSystemPrompt);
    expect(result.length).toBeGreaterThanOrEqual(5);
  });

  it('should cap at maximum 10 conclusions', async () => {
    // AI returns 12 conclusions
    const manyConclusions = Array.from({ length: 12 }, (_, i) => `מסקנה ${i + 1}`);
    mockCreate.mockResolvedValue(mockOpenAIResponse(JSON.stringify(manyConclusions)));

    const messages: ProcessedMessage[] = [
      { content: 'הודעה', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ];

    const result = await generateConclusions(messages, mockSystemPrompt);
    expect(result.length).toBeLessThanOrEqual(10);
  });

  it('should return fallback when OpenAI returns empty response', async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: null } }] });

    const messages: ProcessedMessage[] = [
      { content: 'הודעה', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ];

    const result = await generateConclusions(messages, mockSystemPrompt);
    expect(result).toHaveLength(5);
    expect(result[0]).toContain('מגוון עמדות');
  });
});

describe('estimateConsensus', () => {
  it('should return 50 for empty messages', () => {
    const result = estimateConsensus([]);
    expect(result).toBe(50);
  });

  it('should return value between 0-100', () => {
    const messages: ProcessedMessage[] = [
      { content: 'msg 1', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'msg 2', senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
      { content: 'msg 3', senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
    ];

    const result = estimateConsensus(messages);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });

  it('should return higher consensus with more balanced participation', () => {
    // 1 sender = less balanced
    const onePersonMessages: ProcessedMessage[] = [
      { content: 'msg 1', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'msg 2', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'msg 3', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ];

    // 4 senders = more balanced
    const balancedMessages: ProcessedMessage[] = [
      { content: 'msg 1', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'msg 2', senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
      { content: 'msg 3', senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
      { content: 'msg 4', senderAlias: 4, processingType: 'transformed', timestamp: new Date() },
    ];

    const lowConsensus = estimateConsensus(onePersonMessages);
    const highConsensus = estimateConsensus(balancedMessages);

    expect(highConsensus).toBeGreaterThan(lowConsensus);
  });

  it('should return 50 when all messages are filtered', () => {
    const filteredMessages: ProcessedMessage[] = [
      { content: '', senderAlias: 1, processingType: 'filtered', timestamp: new Date() },
      { content: '', senderAlias: 2, processingType: 'filtered', timestamp: new Date() },
    ];

    const result = estimateConsensus(filteredMessages);
    expect(result).toBe(50);
  });

  it('should ignore filtered messages in calculation', () => {
    const mixedMessages: ProcessedMessage[] = [
      { content: 'msg 1', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: '', senderAlias: 2, processingType: 'filtered', timestamp: new Date() },
      { content: 'msg 3', senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
    ];

    const result = estimateConsensus(mixedMessages);
    // Only 2 unique senders (1 and 3) from valid messages → 2/5 = 0.4 → 50 + 0.4*20 = 58
    expect(result).toBe(58);
  });
});

describe('buildParticipantInfo', () => {
  beforeEach(() => {
    mockHgetall.mockClear();
    mockGetSubTopicReputation.mockClear();
  });

  it('should return ParticipantInfo array from Redis alias mappings', async () => {
    mockHgetall.mockResolvedValue({ 'token-a': '1', 'token-b': '3' });
    mockGetSubTopicReputation
      .mockResolvedValueOnce({ subTopicId: 'sub-1', score: 60, starIntensity: 0.6 })
      .mockResolvedValueOnce({ subTopicId: 'sub-1', score: 30, starIntensity: 0.3 });

    const result = await buildParticipantInfo('room-1', 'sub-1');

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ alias: 1, reputation: { subTopicId: 'sub-1', score: 60, starIntensity: 0.6 } });
    expect(result[1]).toEqual({ alias: 3, reputation: { subTopicId: 'sub-1', score: 30, starIntensity: 0.3 } });
  });

  it('should use getSubTopicReputation for consistency with UI', async () => {
    mockHgetall.mockResolvedValue({ 'token-x': '2' });
    mockGetSubTopicReputation.mockResolvedValue({ subTopicId: 'sub-1', score: 50, starIntensity: 0.5 });

    await buildParticipantInfo('room-1', 'sub-1');

    expect(mockGetSubTopicReputation).toHaveBeenCalledWith('token-x', 'sub-1');
  });

  it('should return empty array when no participants in room', async () => {
    mockHgetall.mockResolvedValue({});
    const result = await buildParticipantInfo('room-1', 'sub-1');
    expect(result).toEqual([]);
  });
});

describe('calculateRoomDuration', () => {
  beforeEach(() => {
    mockHget.mockClear();
  });

  it('should calculate duration from Redis createdAt to now', async () => {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    mockHget.mockResolvedValue(thirtyMinutesAgo);

    const result = await calculateRoomDuration('room-1');

    expect(result.durationMinutes).toBeGreaterThanOrEqual(29);
    expect(result.durationMinutes).toBeLessThanOrEqual(31);
    expect(result.startTime).toBeInstanceOf(Date);
    expect(result.endTime).toBeInstanceOf(Date);
  });

  it('should return 0 duration when createdAt is missing', async () => {
    mockHget.mockResolvedValue(null);
    const result = await calculateRoomDuration('room-1');
    expect(result.durationMinutes).toBe(0);
  });
});

describe('intensityToStars', () => {
  it('should convert 0 intensity to 0 stars', () => {
    expect(intensityToStars(0)).toBe(0);
  });

  it('should convert 1.0 intensity to 5 stars', () => {
    expect(intensityToStars(1.0)).toBe(5);
  });

  it('should convert 0.5 intensity to 3 stars (rounded)', () => {
    expect(intensityToStars(0.5)).toBe(3);
  });

  it('should clamp values above 1 to 5 stars', () => {
    expect(intensityToStars(1.5)).toBe(5);
  });

  it('should clamp negative values to 0 stars', () => {
    expect(intensityToStars(-0.3)).toBe(0);
  });
});

describe('buildParticipantRatings', () => {
  it('should convert ParticipantInfo array to ParticipantRating array', () => {
    const participants: ParticipantInfo[] = [
      { alias: 1, reputation: { subTopicId: 'sub-1', score: 80, starIntensity: 0.8 } },
      { alias: 3, reputation: { subTopicId: 'sub-1', score: 40, starIntensity: 0.4 } },
    ];

    const result = buildParticipantRatings(participants);

    expect(result).toEqual([
      { alias: 1, subTopicStars: 4 },
      { alias: 3, subTopicStars: 2 },
    ]);
  });

  it('should NOT include session tokens in ratings', () => {
    const participants: ParticipantInfo[] = [
      { alias: 2, reputation: { subTopicId: 'sub-1', score: 60, starIntensity: 0.6 } },
    ];

    const result = buildParticipantRatings(participants);
    const resultStr = JSON.stringify(result);

    expect(resultStr).not.toContain('session');
    expect(resultStr).not.toContain('token');
  });
});


describe('validateReportForHeatmap', () => {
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

  it('should return valid for a correct report', () => {
    expect(validateReportForHeatmap(validReport).valid).toBe(true);
  });

  it('should reject report with empty subTopicId', () => {
    const result = validateReportForHeatmap({ ...validReport, subTopicId: '' });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('subTopicId');
  });

  it('should reject report with consensusLevel > 100', () => {
    const result = validateReportForHeatmap({ ...validReport, consensusLevel: 150 });
    expect(result.valid).toBe(false);
  });

  it('should reject report with consensusLevel < 0', () => {
    const result = validateReportForHeatmap({ ...validReport, consensusLevel: -10 });
    expect(result.valid).toBe(false);
  });

  it('should reject report with NaN consensusLevel', () => {
    const result = validateReportForHeatmap({ ...validReport, consensusLevel: NaN });
    expect(result.valid).toBe(false);
  });

  it('should reject report with participantCount <= 0', () => {
    const result = validateReportForHeatmap({ ...validReport, participantCount: 0 });
    expect(result.valid).toBe(false);
  });
});

describe('triggerHeatmapUpdate', () => {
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
    mockQuery.mockClear();
    mockQuery.mockResolvedValue({ rows: [] });
    mockHset.mockClear();
    mockPublish.mockClear();
  });

  it('should update consensus_stats in PostgreSQL', async () => {
    await triggerHeatmapUpdate(validReport);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO consensus_stats'),
      expect.arrayContaining(['sub-1', 65])
    );
  });

  it('should update sub_topics consensus_level in PostgreSQL', async () => {
    await triggerHeatmapUpdate(validReport);
    const updateCall = mockQuery.mock.calls.find(
      (c: unknown[]) => (c[0] as string).includes('UPDATE sub_topics')
    );
    expect(updateCall).toBeDefined();
  });

  it('should update Redis heatmap live state', async () => {
    await triggerHeatmapUpdate(validReport);
    expect(mockHset).toHaveBeenCalledWith(
      'heatmap:sub-1',
      expect.objectContaining({ consensus: '0.65' })
    );
  });

  it('should publish heatmap-update event via Redis', async () => {
    await triggerHeatmapUpdate(validReport);
    expect(mockPublish).toHaveBeenCalledWith(
      'heatmap-update',
      expect.stringContaining('sub-1')
    );
  });

  it('should skip update when report fails validation', async () => {
    await triggerHeatmapUpdate({ ...validReport, subTopicId: '' });
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('should not throw on DB error (graceful failure)', async () => {
    mockQuery.mockRejectedValue(new Error('DB error'));
    await expect(triggerHeatmapUpdate(validReport)).resolves.not.toThrow();
  });
});


describe('computeDiscussionRating', () => {
  it('should return 1 for empty messages with 0 consensus', () => {
    const result = computeDiscussionRating([], 0);
    // diversity = 0/5 = 0, depth = 0/100 = 0, consensus = 0/100 = 0
    // score = round((0*0.3 + 0*0.4 + 0*0.3) * 9 + 1) = round(1) = 1
    expect(result).toBe(1);
  });

  it('should return 10 for max diversity, depth, and consensus', () => {
    // 5+ unique senders, avg length >= 100, consensus = 100
    const messages: ProcessedMessage[] = [
      { content: 'a'.repeat(100), senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'b'.repeat(100), senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
      { content: 'c'.repeat(100), senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
      { content: 'd'.repeat(100), senderAlias: 4, processingType: 'transformed', timestamp: new Date() },
      { content: 'e'.repeat(100), senderAlias: 5, processingType: 'transformed', timestamp: new Date() },
    ];
    const result = computeDiscussionRating(messages, 100);
    // diversity = min(5/5, 1) = 1, depth = min(100/100, 1) = 1, consensus = 100/100 = 1
    // score = round((1*0.3 + 1*0.4 + 1*0.3) * 9 + 1) = round(10) = 10
    expect(result).toBe(10);
  });

  it('should handle partial diversity (3 senders)', () => {
    const messages: ProcessedMessage[] = [
      { content: 'a'.repeat(100), senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'b'.repeat(100), senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
      { content: 'c'.repeat(100), senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
    ];
    const result = computeDiscussionRating(messages, 100);
    // diversity = min(3/5, 1) = 0.6, depth = 1, consensus = 1
    // score = round((0.6*0.3 + 1*0.4 + 1*0.3) * 9 + 1) = round((0.18 + 0.4 + 0.3) * 9 + 1) = round(0.88 * 9 + 1) = round(8.92) = 9
    expect(result).toBe(9);
  });

  it('should handle partial depth (avg length 50)', () => {
    const messages: ProcessedMessage[] = [
      { content: 'a'.repeat(50), senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'b'.repeat(50), senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
      { content: 'c'.repeat(50), senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
      { content: 'd'.repeat(50), senderAlias: 4, processingType: 'transformed', timestamp: new Date() },
      { content: 'e'.repeat(50), senderAlias: 5, processingType: 'transformed', timestamp: new Date() },
    ];
    const result = computeDiscussionRating(messages, 100);
    // diversity = 1, depth = min(50/100, 1) = 0.5, consensus = 1
    // score = round((1*0.3 + 0.5*0.4 + 1*0.3) * 9 + 1) = round((0.3 + 0.2 + 0.3) * 9 + 1) = round(0.8*9 + 1) = round(8.2) = 8
    expect(result).toBe(8);
  });

  it('should always return an integer between 1 and 10', () => {
    const messages: ProcessedMessage[] = [
      { content: 'short', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ];
    const result = computeDiscussionRating(messages, 50);
    expect(Number.isInteger(result)).toBe(true);
    expect(result).toBeGreaterThanOrEqual(1);
    expect(result).toBeLessThanOrEqual(10);
  });

  it('should cap diversity at 1 when more than 5 unique senders', () => {
    const messages: ProcessedMessage[] = [
      { content: 'a'.repeat(100), senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'b'.repeat(100), senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
      { content: 'c'.repeat(100), senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
      { content: 'd'.repeat(100), senderAlias: 4, processingType: 'transformed', timestamp: new Date() },
      { content: 'e'.repeat(100), senderAlias: 5, processingType: 'transformed', timestamp: new Date() },
      { content: 'f'.repeat(100), senderAlias: 6, processingType: 'transformed', timestamp: new Date() },
      { content: 'g'.repeat(100), senderAlias: 7, processingType: 'transformed', timestamp: new Date() },
    ];
    const result = computeDiscussionRating(messages, 100);
    // diversity is capped at 1, depth = 1, consensus = 1 → score = 10
    expect(result).toBe(10);
  });

  it('should cap depth at 1 when avg message length exceeds 100', () => {
    const messages: ProcessedMessage[] = [
      { content: 'a'.repeat(200), senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
      { content: 'b'.repeat(200), senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
      { content: 'c'.repeat(200), senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
      { content: 'd'.repeat(200), senderAlias: 4, processingType: 'transformed', timestamp: new Date() },
      { content: 'e'.repeat(200), senderAlias: 5, processingType: 'transformed', timestamp: new Date() },
    ];
    const result = computeDiscussionRating(messages, 100);
    // diversity = 1, depth capped at 1, consensus = 1 → 10
    expect(result).toBe(10);
  });
});

describe('computeAuthorityRating', () => {
  it('should return 1 for empty participant array', () => {
    expect(computeAuthorityRating([])).toBe(1);
  });

  it('should return 10 for all participants with 5 stars', () => {
    const ratings = [
      { alias: 1 as any, subTopicStars: 5 },
      { alias: 2 as any, subTopicStars: 5 },
      { alias: 3 as any, subTopicStars: 5 },
    ];
    // average = 5, * 2 = 10
    expect(computeAuthorityRating(ratings)).toBe(10);
  });

  it('should return 1 for all participants with 0 stars (clamped)', () => {
    const ratings = [
      { alias: 1 as any, subTopicStars: 0 },
      { alias: 2 as any, subTopicStars: 0 },
    ];
    // average = 0, * 2 = 0, clamped to 1
    expect(computeAuthorityRating(ratings)).toBe(1);
  });

  it('should compute correctly for mixed ratings', () => {
    const ratings = [
      { alias: 1 as any, subTopicStars: 4 },
      { alias: 2 as any, subTopicStars: 2 },
      { alias: 3 as any, subTopicStars: 3 },
    ];
    // average = (4+2+3)/3 = 3, * 2 = 6
    expect(computeAuthorityRating(ratings)).toBe(6);
  });

  it('should round to nearest integer', () => {
    const ratings = [
      { alias: 1 as any, subTopicStars: 3 },
      { alias: 2 as any, subTopicStars: 4 },
    ];
    // average = 3.5, * 2 = 7
    expect(computeAuthorityRating(ratings)).toBe(7);
  });

  it('should round 0.5 up', () => {
    const ratings = [
      { alias: 1 as any, subTopicStars: 1 },
      { alias: 2 as any, subTopicStars: 2 },
      { alias: 3 as any, subTopicStars: 1 },
      { alias: 4 as any, subTopicStars: 2 },
    ];
    // average = 6/4 = 1.5, * 2 = 3
    expect(computeAuthorityRating(ratings)).toBe(3);
  });

  it('should handle single participant', () => {
    const ratings = [{ alias: 1 as any, subTopicStars: 4 }];
    // average = 4, * 2 = 8
    expect(computeAuthorityRating(ratings)).toBe(8);
  });

  it('should always return an integer between 1 and 10', () => {
    // Test a range of star values
    for (let stars = 0; stars <= 5; stars++) {
      const ratings = [{ alias: 1 as any, subTopicStars: stars }];
      const result = computeAuthorityRating(ratings);
      expect(Number.isInteger(result)).toBe(true);
      expect(result).toBeGreaterThanOrEqual(1);
      expect(result).toBeLessThanOrEqual(10);
    }
  });
});
