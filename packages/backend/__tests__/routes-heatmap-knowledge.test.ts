import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import heatmapRouter from '../src/routes/heatmap.js';
import knowledgeRouter from '../src/routes/knowledge.js';

// Mock heatmap aggregator service
vi.mock('../src/services/heatmap-aggregator.js', () => ({
  getHeatmapState: vi.fn(),
  getSubTopicDetails: vi.fn(),
}));

// Mock redis module (required by heatmap-aggregator)
vi.mock('../src/redis/index.js', () => ({
  redis: {},
  REDIS_KEYS: { heatmap: (id: string) => `heatmap:${id}` },
  REDIS_TTL: {},
  serialize: JSON.stringify,
  deserialize: JSON.parse,
}));

// Mock db module
vi.mock('../src/db/index.js', () => ({
  pool: { query: vi.fn() },
}));

// Mock knowledge-helpers module
vi.mock('../src/services/knowledge-helpers.js', () => ({
  groupReportsHierarchically: vi.fn(),
}));

import { getHeatmapState, getSubTopicDetails } from '../src/services/heatmap-aggregator.js';
import { pool } from '../src/db/index.js';
import { groupReportsHierarchically } from '../src/services/knowledge-helpers.js';

const mockedGetHeatmapState = vi.mocked(getHeatmapState);
const mockedGetSubTopicDetails = vi.mocked(getSubTopicDetails);
const mockedPoolQuery = vi.mocked(pool.query);
const mockedGroupReportsHierarchically = vi.mocked(groupReportsHierarchically);

/**
 * Build a minimal Express app with heatmap and knowledge routes.
 * All routes are PUBLIC — no auth middleware applied.
 */
function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/heatmap', heatmapRouter);
  app.use('/api', knowledgeRouter);
  return app;
}

describe('GET /api/heatmap', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return heatmap state without auth', async () => {
    const mockState = {
      superTopics: [
        {
          id: 'st-1',
          name: 'Economics',
          subTopics: [
            { id: 'sub-1', name: 'Inflation', size: 12, saturation: 0.7, isPulsing: false, activeUsers: 8, openRooms: 4 },
          ],
        },
      ],
    };
    mockedGetHeatmapState.mockResolvedValue(mockState);

    const res = await request(app).get('/api/heatmap');

    expect(res.status).toBe(200);
    expect(res.body.superTopics).toHaveLength(1);
    expect(res.body.superTopics[0].subTopics[0].name).toBe('Inflation');
  });

  it('should return only aggregated data (no room IDs, no tokens)', async () => {
    const mockState = {
      superTopics: [
        {
          id: 'st-1',
          name: 'Politics',
          subTopics: [
            { id: 'sub-2', name: 'Elections', size: 5, saturation: 0.4, isPulsing: true, activeUsers: 3, openRooms: 2 },
          ],
        },
      ],
    };
    mockedGetHeatmapState.mockResolvedValue(mockState);

    const res = await request(app).get('/api/heatmap');

    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    // Should NOT contain any session tokens or room IDs
    expect(body).not.toContain('token');
    expect(body).not.toContain('sessionToken');
    expect(body).not.toContain('roomId');
  });

  it('should return 500 if service throws', async () => {
    mockedGetHeatmapState.mockRejectedValue(new Error('Redis connection failed'));

    const res = await request(app).get('/api/heatmap');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to load heatmap' });
  });
});

describe('GET /api/heatmap/:subTopicId', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return sub-topic details without auth', async () => {
    mockedGetSubTopicDetails.mockResolvedValue({
      consensusPercentage: 72,
      highRatedActiveUsers: 5,
      maxDisagreementRoomId: 'room-abc',
    });

    const res = await request(app).get('/api/heatmap/sub-topic-1');

    expect(res.status).toBe(200);
    expect(res.body.consensusPercentage).toBe(72);
    expect(res.body.highRatedActiveUsers).toBe(5);
    expect(res.body.maxDisagreementRoomId).toBe('room-abc');
  });

  it('should return 500 if service throws', async () => {
    mockedGetSubTopicDetails.mockRejectedValue(new Error('DB error'));

    const res = await request(app).get('/api/heatmap/sub-topic-1');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to load sub-topic details' });
  });
});

describe('GET /api/reports', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return hierarchical reports without auth', async () => {
    const mockRows = [
      {
        id: 'r-1', sub_topic_id: 'sub-1', super_topic_id: 'st-1',
        super_topic_name: 'Economics', sub_topic_name: 'Inflation',
        participant_count: 4, conclusions: ['Point A'], consensus_level: 75,
      },
    ];
    mockedPoolQuery.mockResolvedValue({ rows: mockRows, rowCount: 1 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([
      {
        id: 'st-1', name: 'Economics',
        subTopics: [{ id: 'sub-1', name: 'Inflation', reports: [mockRows[0] as never] }],
      },
    ]);

    const res = await request(app).get('/api/reports');

    expect(res.status).toBe(200);
    expect(res.body.superTopics).toHaveLength(1);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(20);
    expect(res.body.hasMore).toBe(false);
  });

  it('should validate UUID format for superTopicId', async () => {
    const res = await request(app).get('/api/reports?superTopicId=invalid-uuid');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid UUID format' });
    expect(mockedPoolQuery).not.toHaveBeenCalled();
  });

  it('should validate UUID format for subTopicId', async () => {
    const res = await request(app).get('/api/reports?subTopicId=not-a-uuid');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid UUID format' });
    expect(mockedPoolQuery).not.toHaveBeenCalled();
  });

  it('should accept valid UUID for superTopicId', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get('/api/reports?superTopicId=a1b2c3d4-e5f6-7890-abcd-ef1234567890');

    expect(res.status).toBe(200);
    expect(res.body.superTopics).toEqual([]);
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE sr.super_topic_id = $1'),
      ['a1b2c3d4-e5f6-7890-abcd-ef1234567890', 21, 0]
    );
  });

  it('should return empty superTopics for non-existent topic IDs', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get('/api/reports?superTopicId=00000000-0000-0000-0000-000000000000');

    expect(res.status).toBe(200);
    expect(res.body.superTopics).toEqual([]);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(20);
    expect(res.body.hasMore).toBe(false);
  });

  it('should support pagination with hasMore=true when more results exist', async () => {
    // Return 21 rows (PAGE_SIZE + 1) to indicate more results
    const mockRows = Array.from({ length: 21 }, (_, i) => ({
      id: `r-${i}`, sub_topic_id: 'sub-1', super_topic_id: 'st-1',
      super_topic_name: 'Topic', sub_topic_name: 'Sub',
    }));
    mockedPoolQuery.mockResolvedValue({ rows: mockRows, rowCount: 21 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get('/api/reports?page=1');

    expect(res.status).toBe(200);
    expect(res.body.hasMore).toBe(true);
    // groupReportsHierarchically should be called with only 20 rows (not 21)
    expect(mockedGroupReportsHierarchically).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'r-0' })])
    );
    const callArg = mockedGroupReportsHierarchically.mock.calls[0][0];
    expect(callArg).toHaveLength(20);
  });

  it('should enforce fixed page size (cannot request more than 20)', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get('/api/reports?page=2');

    expect(res.status).toBe(200);
    expect(res.body.pageSize).toBe(20);
    // Verify LIMIT is PAGE_SIZE+1=21 and OFFSET is 20
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('LIMIT'),
      [21, 20] // PAGE_SIZE+1, offset=(2-1)*20=20
    );
  });

  it('should NOT include session tokens in response', async () => {
    const mockRows = [
      {
        id: 'r-1', sub_topic_id: 'sub-1', super_topic_id: 'st-1',
        super_topic_name: 'Topic', sub_topic_name: 'Sub',
        participant_count: 4, conclusions: ['X'], consensus_level: 80,
      },
    ];
    mockedPoolQuery.mockResolvedValue({ rows: mockRows, rowCount: 1 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([
      { id: 'st-1', name: 'Topic', subTopics: [{ id: 'sub-1', name: 'Sub', reports: [mockRows[0]] }] },
    ]);

    const res = await request(app).get('/api/reports');

    const body = JSON.stringify(res.body);
    expect(body).not.toContain('sessionToken');
    expect(body).not.toContain('chat_room_id');
  });

  it('should return 500 if DB throws', async () => {
    mockedPoolQuery.mockRejectedValue(new Error('Connection lost'));

    const res = await request(app).get('/api/reports');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to load reports' });
  });
});

describe('GET /api/reports/:id', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return a specific report with extended fields', async () => {
    const mockReport = {
      id: 'report-123',
      sub_topic_id: 'sub-1',
      super_topic_id: 'st-1',
      participant_count: 5,
      conclusions: ['Conclusion 1', 'Conclusion 2'],
      consensus_level: 85,
      system_prompt_link: 'https://example.com/prompt',
      authority_rating: 7,
      discussion_rating: 8,
      source_links: ['https://example.com/source1'],
      assumptions_document_link: 'https://example.com/assumptions',
    };
    mockedPoolQuery.mockResolvedValue({ rows: [mockReport], rowCount: 1 } as never);

    const res = await request(app).get('/api/reports/report-123');

    expect(res.status).toBe(200);
    expect(res.body.id).toBe('report-123');
    expect(res.body.conclusions).toEqual(['Conclusion 1', 'Conclusion 2']);
    expect(res.body.authority_rating).toBe(7);
    expect(res.body.discussion_rating).toBe(8);
    expect(res.body.source_links).toEqual(['https://example.com/source1']);
    expect(res.body.assumptions_document_link).toBe('https://example.com/assumptions');
  });

  it('should return 404 for non-existent report', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const res = await request(app).get('/api/reports/non-existent');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Report not found' });
  });

  it('should return 500 if DB throws', async () => {
    mockedPoolQuery.mockRejectedValue(new Error('Connection lost'));

    const res = await request(app).get('/api/reports/report-123');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to load report' });
  });
});

describe('GET /api/reports/search', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return all reports when query is empty', async () => {
    const mockRows = [
      {
        id: 'r-1', sub_topic_id: 'sub-1', super_topic_id: 'st-1',
        super_topic_name: 'Economics', sub_topic_name: 'Inflation',
        participant_count: 4, conclusions: ['Point A'], consensus_level: 75,
      },
    ];
    mockedPoolQuery.mockResolvedValue({ rows: mockRows, rowCount: 1 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([
      {
        id: 'st-1', name: 'Economics',
        subTopics: [{ id: 'sub-1', name: 'Inflation', reports: [mockRows[0] as never] }],
      },
    ]);

    const res = await request(app).get('/api/reports/search');

    expect(res.status).toBe(200);
    expect(res.body.superTopics).toHaveLength(1);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(20);
    expect(res.body.hasMore).toBe(false);
    // Should NOT have WHERE clause with ILIKE when query is empty
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.not.stringContaining('ILIKE'),
      [21, 0]
    );
  });

  it('should search case-insensitive in conclusions and sub_topic name', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get('/api/reports/search?query=climate');

    expect(res.status).toBe(200);
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('ILIKE'),
      ['climate', 21, 0]
    );
    // Verify it searches both conclusions and sub_topic name
    const sql = mockedPoolQuery.mock.calls[0][0] as string;
    expect(sql).toContain('sr.conclusions::text ILIKE');
    expect(sql).toContain('sub.name ILIKE');
  });

  it('should filter by superTopicId when provided', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get(
      '/api/reports/search?query=test&superTopicId=a1b2c3d4-e5f6-7890-abcd-ef1234567890'
    );

    expect(res.status).toBe(200);
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('sr.super_topic_id = $2'),
      ['test', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 21, 0]
    );
  });

  it('should validate UUID format for superTopicId', async () => {
    const res = await request(app).get('/api/reports/search?superTopicId=not-valid');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid UUID format' });
    expect(mockedPoolQuery).not.toHaveBeenCalled();
  });

  it('should support pagination', async () => {
    // Return 21 rows to indicate more results
    const mockRows = Array.from({ length: 21 }, (_, i) => ({
      id: `r-${i}`, sub_topic_id: 'sub-1', super_topic_id: 'st-1',
      super_topic_name: 'Topic', sub_topic_name: 'Sub',
    }));
    mockedPoolQuery.mockResolvedValue({ rows: mockRows, rowCount: 21 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get('/api/reports/search?query=test&page=2');

    expect(res.status).toBe(200);
    expect(res.body.hasMore).toBe(true);
    expect(res.body.page).toBe(2);
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.any(String),
      ['test', 21, 20] // query, LIMIT, OFFSET=(2-1)*20
    );
    // groupReportsHierarchically should be called with only 20 rows
    const callArg = mockedGroupReportsHierarchically.mock.calls[0][0];
    expect(callArg).toHaveLength(20);
  });

  it('should return hierarchical format', async () => {
    const mockRows = [
      {
        id: 'r-1', sub_topic_id: 'sub-1', super_topic_id: 'st-1',
        super_topic_name: 'Science', sub_topic_name: 'Biology',
        conclusions: ['DNA is complex'], consensus_level: 90,
      },
    ];
    mockedPoolQuery.mockResolvedValue({ rows: mockRows, rowCount: 1 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([
      {
        id: 'st-1', name: 'Science',
        subTopics: [{ id: 'sub-1', name: 'Biology', reports: [mockRows[0] as never] }],
      },
    ]);

    const res = await request(app).get('/api/reports/search?query=DNA');

    expect(res.status).toBe(200);
    expect(res.body.superTopics[0].name).toBe('Science');
    expect(res.body.superTopics[0].subTopics[0].name).toBe('Biology');
    expect(mockedGroupReportsHierarchically).toHaveBeenCalledWith(mockRows);
  });

  it('should return 500 if DB throws', async () => {
    mockedPoolQuery.mockRejectedValue(new Error('Connection lost'));

    const res = await request(app).get('/api/reports/search?query=test');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to load reports' });
  });

  it('should treat whitespace-only query as empty (return all)', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);
    mockedGroupReportsHierarchically.mockReturnValue([]);

    const res = await request(app).get('/api/reports/search?query=%20%20');

    expect(res.status).toBe(200);
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.not.stringContaining('ILIKE'),
      [21, 0]
    );
  });
});

describe('GET /api/consensus/:subTopicId', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return consensus stats', async () => {
    const mockStats = {
      agreement_percentage: 78,
      total_reports: 15,
      position_distribution: { for: 10, against: 3, neutral: 2 },
      last_updated: '2024-01-15T10:00:00Z',
    };
    mockedPoolQuery.mockResolvedValue({ rows: [mockStats], rowCount: 1 } as never);

    const res = await request(app).get('/api/consensus/sub-topic-1');

    expect(res.status).toBe(200);
    expect(res.body.agreement_percentage).toBe(78);
    expect(res.body.total_reports).toBe(15);
    expect(res.body.position_distribution).toEqual({ for: 10, against: 3, neutral: 2 });
  });

  it('should return defaults when no stats exist', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const res = await request(app).get('/api/consensus/new-topic');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      agreement_percentage: 50,
      total_reports: 0,
      position_distribution: {},
    });
  });

  it('should return 500 if DB throws', async () => {
    mockedPoolQuery.mockRejectedValue(new Error('Query timeout'));

    const res = await request(app).get('/api/consensus/sub-topic-1');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to load consensus stats' });
  });
});
