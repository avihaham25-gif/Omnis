import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import reputationRouter from '../src/routes/reputation.js';
import suggestRouter from '../src/routes/suggest.js';
import { requireSession } from '../src/middleware/auth.js';

// Mock reputation engine
vi.mock('../src/services/reputation-engine.js', () => ({
  calculateReputation: vi.fn(),
  getSubTopicReputation: vi.fn(),
  getReputationBreakdown: vi.fn(),
  hashSessionToken: vi.fn(),
  updateReputation: vi.fn(),
}));

// Mock AI suggestion service
vi.mock('../src/services/ai-suggestion.js', () => ({
  suggestPrompt: vi.fn(),
}));

// Mock session manager
vi.mock('../src/services/session-manager.js', () => ({
  createSession: vi.fn(),
  validateSession: vi.fn(),
}));

// Mock redis module
vi.mock('../src/redis/index.js', () => ({
  redis: {},
  REDIS_KEYS: { session: (t: string) => `session:${t}` },
  REDIS_TTL: { SESSION: 86400 },
  serialize: JSON.stringify,
  deserialize: JSON.parse,
  cleanupRoomData: vi.fn(),
}));

// Mock db module
vi.mock('../src/db/index.js', () => ({
  pool: { query: vi.fn() },
}));

import { validateSession } from '../src/services/session-manager.js';
import { calculateReputation, getSubTopicReputation, getReputationBreakdown } from '../src/services/reputation-engine.js';
import { suggestPrompt } from '../src/services/ai-suggestion.js';

const mockedValidateSession = vi.mocked(validateSession);
const mockedCalculateReputation = vi.mocked(calculateReputation);
const mockedGetSubTopicReputation = vi.mocked(getSubTopicReputation);
const mockedGetReputationBreakdown = vi.mocked(getReputationBreakdown);
const mockedSuggestPrompt = vi.mocked(suggestPrompt);

/**
 * Build a minimal Express app with reputation and suggest routes for testing.
 */
function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/reputation', requireSession, reputationRouter);
  app.use('/api/suggest', requireSession, suggestRouter);
  return app;
}

describe('GET /api/reputation', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return breakdown for the authenticated user', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedGetReputationBreakdown.mockResolvedValue({
      timeSpent: 120,
      likesReceived: 5,
      votesReceived: 3,
      approvedPromptInitiatives: 1,
      bySubTopic: new Map([
        ['topic-1', { subTopicId: 'topic-1', score: 45, starIntensity: 0.45 }],
      ]),
    });

    const res = await request(app)
      .get('/api/reputation')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(200);
    expect(res.body.timeSpent).toBe(120);
    expect(res.body.likesReceived).toBe(5);
    expect(res.body.votesReceived).toBe(3);
    expect(res.body.approvedPromptInitiatives).toBe(1);
    expect(res.body.bySubTopic).toEqual({ 'topic-1': { subTopicId: 'topic-1', score: 45, starIntensity: 0.45 } });
    // Verify service was called with the session token (not any user ID)
    expect(mockedGetReputationBreakdown).toHaveBeenCalledWith('valid-token');
  });

  it('should return 401 without session token', async () => {
    const res = await request(app).get('/api/reputation');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });

  it('should use the session token from header (not from URL params)', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedGetReputationBreakdown.mockResolvedValue({
      timeSpent: 0,
      likesReceived: 0,
      votesReceived: 0,
      approvedPromptInitiatives: 0,
      bySubTopic: new Map(),
    });

    await request(app)
      .get('/api/reputation')
      .set('X-Session-Token', 'my-token');

    // The service is called with the header token
    expect(mockedGetReputationBreakdown).toHaveBeenCalledWith('my-token');
  });

  it('should NOT accept a userId parameter (no way to query other users)', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedGetReputationBreakdown.mockResolvedValue({
      timeSpent: 0,
      likesReceived: 0,
      votesReceived: 0,
      approvedPromptInitiatives: 0,
      bySubTopic: new Map(),
    });

    // Even if query params are passed, the service is called with session token only
    await request(app)
      .get('/api/reputation?userId=other-user')
      .set('X-Session-Token', 'my-token');

    expect(mockedGetReputationBreakdown).toHaveBeenCalledWith('my-token');
  });
});

describe('GET /api/reputation/profile', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return 5-star profile for the authenticated user', async () => {
    mockedValidateSession.mockResolvedValue(true);
    const mockProfile = {
      stars: [
        { domain: 'גיאופוליטיקה', color: '#e53e3e', intensity: 0.6, score: 60 },
        { domain: 'רפואה', color: '#3182ce', intensity: 0.3, score: 30 },
        { domain: 'כלכלה', color: '#38a169', intensity: 0, score: 0 },
        { domain: 'טכנולוגיה', color: '#805ad5', intensity: 0.8, score: 80 },
        { domain: 'חברה', color: '#dd6b20', intensity: 0.1, score: 10 },
      ],
      overallScore: 36,
    };
    mockedCalculateReputation.mockResolvedValue(mockProfile);

    const res = await request(app)
      .get('/api/reputation/profile')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(200);
    expect(res.body.stars).toHaveLength(5);
    expect(res.body.overallScore).toBe(36);
    expect(mockedCalculateReputation).toHaveBeenCalledWith('valid-token');
  });

  it('should return 401 without session token', async () => {
    const res = await request(app).get('/api/reputation/profile');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });
});

describe('GET /api/reputation/:subTopicId', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return sub-topic reputation for authenticated user', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedGetSubTopicReputation.mockResolvedValue({
      subTopicId: 'sub-topic-1',
      score: 72,
      starIntensity: 0.72,
    });

    const res = await request(app)
      .get('/api/reputation/sub-topic-1')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      subTopicId: 'sub-topic-1',
      score: 72,
      starIntensity: 0.72,
    });
  });

  it('should return 401 without session token', async () => {
    const res = await request(app).get('/api/reputation/sub-topic-1');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });

  it('should pass the session token to the service (not the subTopicId as user ID)', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedGetSubTopicReputation.mockResolvedValue({
      subTopicId: 'sub-topic-1',
      score: 0,
      starIntensity: 0,
    });

    await request(app)
      .get('/api/reputation/sub-topic-1')
      .set('X-Session-Token', 'my-session-token');

    // First arg is the session token, second is the subTopicId
    expect(mockedGetSubTopicReputation).toHaveBeenCalledWith('my-session-token', 'sub-topic-1');
  });
});

describe('GET /api/suggest/:subTopicId', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return a suggested prompt', async () => {
    mockedValidateSession.mockResolvedValue(true);
    const mockSuggestion = {
      prompt: {
        clauses: [
          { content: 'נושא הדיון: כלכלה. מטרת הדיון היא לבחון את הנושא ממגוון זוויות.' },
          { content: 'כל משתתף/ת מוזמנ/ת לשתף נקודת מבט ייחודית.' },
        ],
      },
      basedOn: 'generic_principles' as const,
      confidence: 0.3,
      reasoning: 'אין מספיק דיונים קודמים בנושא זה.',
    };
    mockedSuggestPrompt.mockResolvedValue(mockSuggestion);

    const res = await request(app)
      .get('/api/suggest/sub-topic-1')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(200);
    expect(res.body.prompt.clauses).toHaveLength(2);
    expect(res.body.basedOn).toBe('generic_principles');
    expect(res.body.confidence).toBe(0.3);
    expect(mockedSuggestPrompt).toHaveBeenCalledWith('sub-topic-1');
  });

  it('should return 401 without session token', async () => {
    const res = await request(app).get('/api/suggest/sub-topic-1');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });

  it('should NOT include session info in the suggestion response', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedSuggestPrompt.mockResolvedValue({
      prompt: { clauses: [{ content: 'Test clause' }] },
      basedOn: 'generic_principles' as const,
      confidence: 0.3,
      reasoning: 'Generic principles.',
    });

    const res = await request(app)
      .get('/api/suggest/sub-topic-1')
      .set('X-Session-Token', 'my-secret-token');

    expect(res.status).toBe(200);
    // Response should not contain the session token
    const responseText = JSON.stringify(res.body);
    expect(responseText).not.toContain('my-secret-token');
  });
});
