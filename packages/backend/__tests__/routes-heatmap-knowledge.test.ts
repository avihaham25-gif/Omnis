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

import { getHeatmapState, getSubTopicDetails } from '../src/services/heatmap-aggregator.js';
import { pool } from '../src/db/index.js';

const mockedGetHeatmapState = vi.mocked(getHeatmapState);
const mockedGetSubTopicDetails = vi.mocked(getSubTopicDetails);
const mockedPoolQuery = vi.mocked(pool.query);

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

  it('should return paginated reports without auth', async () => {
    const mockReports = [
      { id: 'r-1', sub_topic_id: 'sub-1', participant_count: 4, conclusions: ['Point A'], consensus_level: 75 },
      { id: 'r-2', sub_topic_id: 'sub-2', participant_count: 3, conclusions: ['Point B'], consensus_level: 60 },
    ];
    mockedPoolQuery.mockResolvedValue({ rows: mockReports, rowCount: 2 } as never);

    const res = await request(app).get('/api/reports');

    expect(res.status).toBe(200);
    expect(res.body.reports).toHaveLength(2);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(20);
    expect(res.body.hasMore).toBe(false);
  });

  it('should support subTopicId filter', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [{ id: 'r-1' }], rowCount: 1 } as never);

    const res = await request(app).get('/api/reports?subTopicId=sub-topic-1');

    expect(res.status).toBe(200);
    // Verify the query was called with subTopicId as first param
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE sub_topic_id = $1'),
      ['sub-topic-1', 20, 0]
    );
  });

  it('should enforce fixed page size (cannot request more than 20)', async () => {
    mockedPoolQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never);

    const res = await request(app).get('/api/reports?page=2');

    expect(res.status).toBe(200);
    expect(res.body.pageSize).toBe(20);
    // Verify LIMIT is always 20
    expect(mockedPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('LIMIT $1'),
      [20, 20] // PAGE_SIZE, offset=(2-1)*20=20
    );
  });

  it('should NOT include session tokens in response', async () => {
    const mockReports = [
      { id: 'r-1', sub_topic_id: 'sub-1', participant_count: 4, conclusions: ['X'], consensus_level: 80 },
    ];
    mockedPoolQuery.mockResolvedValue({ rows: mockReports, rowCount: 1 } as never);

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

  it('should return a specific report', async () => {
    const mockReport = {
      id: 'report-123',
      sub_topic_id: 'sub-1',
      super_topic_id: 'st-1',
      participant_count: 5,
      conclusions: ['Conclusion 1', 'Conclusion 2'],
      consensus_level: 85,
      system_prompt_link: 'https://example.com/prompt',
    };
    mockedPoolQuery.mockResolvedValue({ rows: [mockReport], rowCount: 1 } as never);

    const res = await request(app).get('/api/reports/report-123');

    expect(res.status).toBe(200);
    expect(res.body.id).toBe('report-123');
    expect(res.body.conclusions).toEqual(['Conclusion 1', 'Conclusion 2']);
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
