import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import sessionRouter from '../src/routes/session.js';
import roomsRouter from '../src/routes/rooms.js';
import { requireSession } from '../src/middleware/auth.js';

// Mock session manager
vi.mock('../src/services/session-manager.js', () => ({
  createSession: vi.fn(),
  validateSession: vi.fn(),
}));

// Mock chat room manager
vi.mock('../src/services/chat-room-manager.js', () => ({
  createRoom: vi.fn(),
  discoverRooms: vi.fn(),
  getActiveRooms: vi.fn(),
  getRoomState: vi.fn(),
}));

// Mock redis module (required by session-manager)
vi.mock('../src/redis/index.js', () => ({
  redis: {},
  REDIS_KEYS: { session: (t: string) => `session:${t}` },
  REDIS_TTL: { SESSION: 86400 },
  serialize: JSON.stringify,
  deserialize: JSON.parse,
  cleanupRoomData: vi.fn(),
}));

// Mock db module (required by chat-room-manager)
vi.mock('../src/db/index.js', () => ({
  pool: { query: vi.fn() },
}));

import { createSession, validateSession } from '../src/services/session-manager.js';
import { createRoom, discoverRooms, getActiveRooms, getRoomState } from '../src/services/chat-room-manager.js';
import { pool } from '../src/db/index.js';

const mockedCreateSession = vi.mocked(createSession);
const mockedValidateSession = vi.mocked(validateSession);
const mockedCreateRoom = vi.mocked(createRoom);
const mockedDiscoverRooms = vi.mocked(discoverRooms);
const mockedGetActiveRooms = vi.mocked(getActiveRooms);
const mockedGetRoomState = vi.mocked(getRoomState);
const mockedPoolQuery = vi.mocked(pool.query);

/**
 * Build a minimal Express app with the session and rooms routes
 * for testing purposes (avoids Socket.IO and full server setup).
 */
function createTestApp() {
  const app = express();
  app.use(express.json());
  // Public route
  app.use('/api/session', sessionRouter);
  // Protected routes
  app.use('/api/rooms', requireSession, roomsRouter);
  return app;
}

describe('POST /api/session', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return 201 with a token', async () => {
    mockedCreateSession.mockResolvedValue('test-token-uuid');

    const res = await request(app).post('/api/session');

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ token: 'test-token-uuid' });
    expect(mockedCreateSession).toHaveBeenCalledOnce();
  });

  it('should not require any auth header', async () => {
    mockedCreateSession.mockResolvedValue('another-token');

    const res = await request(app)
      .post('/api/session');
    // No X-Session-Token header sent — should still work

    expect(res.status).toBe(201);
  });

  it('should return 500 if createSession throws', async () => {
    mockedCreateSession.mockRejectedValue(new Error('Redis down'));

    const res = await request(app).post('/api/session');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to create session' });
  });
});

describe('POST /api/rooms (authenticated)', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return 201 with room data', async () => {
    mockedValidateSession.mockResolvedValue(true);
    // Mock the sub_topic validation query
    mockedPoolQuery.mockResolvedValue({ rows: [{ id: 'topic-1' }], rowCount: 1 } as never);
    const mockRoom = {
      id: 'room-1',
      subTopicId: 'topic-1',
      systemPrompt: { clauses: [{ content: 'Discuss economics' }] },
      participants: [],
      maxParticipants: 5 as const,
      createdAt: new Date('2024-01-01'),
      founders: ['valid-token'],
    };
    mockedCreateRoom.mockResolvedValue(mockRoom);

    const res = await request(app)
      .post('/api/rooms')
      .set('X-Session-Token', 'valid-token')
      .send({
        subTopicId: 'topic-1',
        systemPrompt: { clauses: [{ content: 'Discuss economics' }] },
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id', 'room-1');
    expect(mockedCreateRoom).toHaveBeenCalledWith(
      'topic-1',
      { clauses: [{ content: 'Discuss economics' }] },
      ['valid-token']
    );
  });

  it('should return 401 without session token', async () => {
    const res = await request(app)
      .post('/api/rooms')
      .send({ subTopicId: 'topic-1', systemPrompt: { clauses: [{ content: 'Test' }] } });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });

  it('should return 401 with invalid session', async () => {
    mockedValidateSession.mockResolvedValue(false);

    const res = await request(app)
      .post('/api/rooms')
      .set('X-Session-Token', 'invalid-token')
      .send({ subTopicId: 'topic-1', systemPrompt: { clauses: [{ content: 'Test' }] } });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid or expired session' });
  });

  it('should return 400 for invalid prompt', async () => {
    mockedValidateSession.mockResolvedValue(true);
    // Mock the sub_topic validation query
    mockedPoolQuery.mockResolvedValue({ rows: [{ id: 'topic-1' }], rowCount: 1 } as never);
    mockedCreateRoom.mockRejectedValue(new Error('Prompt must have 1-5 clauses'));

    const res = await request(app)
      .post('/api/rooms')
      .set('X-Session-Token', 'valid-token')
      .send({ subTopicId: 'topic-1', systemPrompt: { clauses: [] } });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Prompt must have 1-5 clauses' });
  });
});

describe('GET /api/rooms/active', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return array of room IDs', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedGetActiveRooms.mockResolvedValue(['room-1', 'room-2']);

    const res = await request(app)
      .get('/api/rooms/active')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rooms: ['room-1', 'room-2'] });
  });

  it('should return 401 without session token', async () => {
    const res = await request(app).get('/api/rooms/active');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });
});

describe('GET /api/rooms/discover', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return grouped discoverable rooms', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedDiscoverRooms.mockResolvedValue({
      groups: [
        {
          superTopicId: 'st-1',
          superTopicName: 'מדעי החברה',
          rooms: [
            {
              id: 'room-1',
              subTopicId: 'sub-1',
              subTopicName: 'אי-שוויון',
              superTopicId: 'st-1',
              superTopicName: 'מדעי החברה',
              participantCount: 2,
              maxParticipants: 5,
              status: 'active',
              createdAt: '2024-01-01T00:00:00.000Z',
              promptPreview: 'דיון על פערים חברתיים',
            },
          ],
        },
      ],
      totalRooms: 1,
    });

    const res = await request(app)
      .get('/api/rooms/discover')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(200);
    expect(res.body.totalRooms).toBe(1);
    expect(res.body.groups[0].rooms[0].id).toBe('room-1');
    expect(mockedDiscoverRooms).toHaveBeenCalledOnce();
  });

  it('should return 401 without session token', async () => {
    const res = await request(app).get('/api/rooms/discover');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });
});

describe('GET /api/rooms/:id', () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createTestApp();
  });

  it('should return room state', async () => {
    mockedValidateSession.mockResolvedValue(true);
    const mockState = {
      id: 'room-1',
      subTopicId: 'topic-1',
      systemPrompt: { clauses: [{ content: 'Test' }] },
      participants: [1, 3] as const,
      status: 'active' as const,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    mockedGetRoomState.mockResolvedValue(mockState);

    const res = await request(app)
      .get('/api/rooms/room-1')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id', 'room-1');
    expect(res.body.participants).toEqual([1, 3]);
  });

  it('should return 404 for non-existent room', async () => {
    mockedValidateSession.mockResolvedValue(true);
    mockedGetRoomState.mockResolvedValue(null);

    const res = await request(app)
      .get('/api/rooms/non-existent')
      .set('X-Session-Token', 'valid-token');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Room not found' });
  });

  it('should return 401 without session token', async () => {
    const res = await request(app).get('/api/rooms/room-1');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Session token required' });
  });
});
