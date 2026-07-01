import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock ioredis — the factory is hoisted, so we initialize globalThis state inside it
vi.mock('ioredis', () => {
  // Initialize shared state on globalThis (accessible from tests)
  const state = { messageHandler: null as Function | null, subscriberInstance: null as Record<string, unknown> | null };
  (globalThis as Record<string, unknown>).__heatmapMockState = state;

  const RedisMock = vi.fn(function (this: Record<string, unknown>) {
    this.subscribe = vi.fn().mockResolvedValue(undefined);
    this.on = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (event === 'message') {
        state.messageHandler = handler;
      }
    });
    this.hget = vi.fn().mockResolvedValue(null);
    this.hset = vi.fn().mockResolvedValue(1);
    this.hgetall = vi.fn().mockResolvedValue({});
    this.exists = vi.fn().mockResolvedValue(1);
    this.lrange = vi.fn().mockResolvedValue([]);
    this.rpush = vi.fn().mockResolvedValue(1);
    this.pipeline = vi.fn().mockReturnValue({
      del: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    });

    state.subscriberInstance = this;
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
  validateSession: vi.fn().mockResolvedValue(true),
  getAlias: vi.fn().mockResolvedValue(1),
  assignAlias: vi.fn().mockResolvedValue(1),
  createSession: vi.fn().mockResolvedValue('mock-token'),
}));

// Mock chat-room-manager
vi.mock('../src/services/chat-room-manager.js', () => ({
  joinRoom: vi.fn().mockResolvedValue({ success: true, alias: 1 }),
  leaveRoom: vi.fn().mockResolvedValue({ roomClosed: false }),
  getRoomState: vi.fn().mockResolvedValue(null),
}));

// Mock ai-mediator
vi.mock('../src/services/ai-mediator.js', () => ({
  processMessage: vi.fn().mockResolvedValue({
    content: 'Processed',
    senderAlias: 1,
    processingType: 'transformed',
    timestamp: new Date(),
  }),
}));

import { Server as SocketIOServer } from 'socket.io';
import { createServer } from 'node:http';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import { registerChatEvents } from '../src/events/chat-events.js';
import { registerHeatmapEvents, HEATMAP_ROOM } from '../src/events/heatmap-events.js';

// Helper to access the mock state
function getMockState() {
  return (globalThis as Record<string, unknown>).__heatmapMockState as {
    messageHandler: ((channel: string, message: string) => void) | null;
    subscriberInstance: Record<string, unknown> | null;
  };
}

describe('Heatmap WebSocket Events', () => {
  let io: SocketIOServer;
  let httpServer: ReturnType<typeof createServer>;
  let port: number;

  function createClient(token?: string): ClientSocket {
    return ioc(`http://localhost:${port}`, {
      autoConnect: false,
      auth: token !== undefined ? { token } : {},
    });
  }

  function waitForEvent(socket: ClientSocket, event: string, timeout = 2000): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for event: ${event}`)), timeout);
      socket.once(event, (data: unknown) => {
        clearTimeout(timer);
        resolve(data);
      });
    });
  }

  function waitForNoEvent(socket: ClientSocket, event: string, duration = 300): Promise<boolean> {
    return new Promise((resolve) => {
      let received = false;
      socket.once(event, () => { received = true; });
      setTimeout(() => resolve(!received), duration);
    });
  }

  beforeEach(async () => {
    // Create fresh server
    httpServer = createServer();
    io = new SocketIOServer(httpServer, {
      cors: { origin: '*' },
    });

    // Register chat events (handles auth)
    registerChatEvents(io);
    // Register heatmap events (creates Redis subscriber)
    registerHeatmapEvents(io);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        const addr = httpServer.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterEach(async () => {
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  describe('subscribe-heatmap', () => {
    it('should join heatmap-viewers room and confirm subscription', async () => {
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      const subscribedPromise = waitForEvent(client, 'heatmap-subscribed');
      client.emit('subscribe-heatmap');

      const result = await subscribedPromise;
      expect(result).toEqual({ status: 'ok' });

      client.disconnect();
    });

    it('should receive heatmap-update events after subscribing', async () => {
      const state = getMockState();
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Subscribe to heatmap
      await new Promise<void>((resolve) => {
        client.once('heatmap-subscribed', () => resolve());
        client.emit('subscribe-heatmap');
      });

      // Simulate Redis Pub/Sub message
      const updateData = { subTopicId: 'sub-1', consensus: 0.75, activeUsers: 10 };
      const updatePromise = waitForEvent(client, 'heatmap-update');

      expect(state.messageHandler).not.toBeNull();
      state.messageHandler!('heatmap-update', JSON.stringify(updateData));

      const received = await updatePromise;
      expect(received).toEqual(updateData);

      client.disconnect();
    });

    it('should NOT receive heatmap events before subscribing', async () => {
      const state = getMockState();
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Do NOT subscribe — just connect

      // Simulate Redis Pub/Sub message
      if (state.messageHandler) {
        state.messageHandler('heatmap-update', JSON.stringify({ subTopicId: 'sub-1' }));
      }

      const noEvent = await waitForNoEvent(client, 'heatmap-update');
      expect(noEvent).toBe(true);

      client.disconnect();
    });
  });

  describe('unsubscribe-heatmap', () => {
    it('should stop receiving heatmap events after unsubscribing', async () => {
      const state = getMockState();
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Subscribe first
      await new Promise<void>((resolve) => {
        client.once('heatmap-subscribed', () => resolve());
        client.emit('subscribe-heatmap');
      });

      // Unsubscribe
      client.emit('unsubscribe-heatmap');

      // Small delay to ensure room leave is processed
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Simulate Redis Pub/Sub message
      if (state.messageHandler) {
        state.messageHandler('heatmap-update', JSON.stringify({ subTopicId: 'sub-2' }));
      }

      const noEvent = await waitForNoEvent(client, 'heatmap-update');
      expect(noEvent).toBe(true);

      client.disconnect();
    });
  });

  describe('heatmap-update (from Redis Pub/Sub)', () => {
    it('should forward heatmap-update from Redis to heatmap-viewers room', async () => {
      const state = getMockState();
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Subscribe to heatmap
      await new Promise<void>((resolve) => {
        client.once('heatmap-subscribed', () => resolve());
        client.emit('subscribe-heatmap');
      });

      const updateData = {
        subTopicId: 'economics-inflation',
        consensus: 0.62,
        activeUsers: 15,
        openRooms: 3,
      };

      const updatePromise = waitForEvent(client, 'heatmap-update');
      state.messageHandler!('heatmap-update', JSON.stringify(updateData));

      const received = await updatePromise;
      expect(received).toEqual(updateData);

      client.disconnect();
    });

    it('should NOT forward to clients not in heatmap-viewers room', async () => {
      const state = getMockState();
      // Client1 subscribes to heatmap, client2 does not
      const client1 = createClient('token-1');
      const client2 = createClient('token-2');

      client1.connect();
      client2.connect();

      await Promise.all([
        new Promise<void>((resolve) => client1.on('connect', () => resolve())),
        new Promise<void>((resolve) => client2.on('connect', () => resolve())),
      ]);

      // Only client1 subscribes
      await new Promise<void>((resolve) => {
        client1.once('heatmap-subscribed', () => resolve());
        client1.emit('subscribe-heatmap');
      });

      const updateData = { subTopicId: 'sub-1', consensus: 0.8 };

      const client1Promise = waitForEvent(client1, 'heatmap-update');

      state.messageHandler!('heatmap-update', JSON.stringify(updateData));

      // Client1 should receive it
      const received = await client1Promise;
      expect(received).toEqual(updateData);

      // Client2 should NOT receive it
      const noEvent = await waitForNoEvent(client2, 'heatmap-update');
      expect(noEvent).toBe(true);

      client1.disconnect();
      client2.disconnect();
    });
  });

  describe('heatmap-pulse (from Redis Pub/Sub)', () => {
    it('should forward heatmap-pulse immediately from Redis to viewers', async () => {
      const state = getMockState();
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Subscribe to heatmap
      await new Promise<void>((resolve) => {
        client.once('heatmap-subscribed', () => resolve());
        client.emit('subscribe-heatmap');
      });

      const pulseData = {
        subTopicId: 'geopolitics-nato',
        previousConsensus: 0.72,
        newConsensus: 0.45,
        difference: 0.27,
        timestamp: '2024-01-01T12:00:00.000Z',
      };

      const pulsePromise = waitForEvent(client, 'heatmap-pulse');
      state.messageHandler!('heatmap-pulse', JSON.stringify(pulseData));

      const received = await pulsePromise;
      expect(received).toEqual(pulseData);

      client.disconnect();
    });

    it('should include subTopicId and consensus data in pulse event', async () => {
      const state = getMockState();
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Subscribe
      await new Promise<void>((resolve) => {
        client.once('heatmap-subscribed', () => resolve());
        client.emit('subscribe-heatmap');
      });

      const pulseData = {
        subTopicId: 'medicine-vaccines',
        previousConsensus: 0.85,
        newConsensus: 0.60,
        difference: 0.25,
        timestamp: '2024-06-15T08:30:00.000Z',
      };

      const pulsePromise = waitForEvent(client, 'heatmap-pulse');
      state.messageHandler!('heatmap-pulse', JSON.stringify(pulseData));

      const received = await pulsePromise as Record<string, unknown>;
      expect(received).toHaveProperty('subTopicId', 'medicine-vaccines');
      expect(received).toHaveProperty('previousConsensus', 0.85);
      expect(received).toHaveProperty('newConsensus', 0.60);
      expect(received).toHaveProperty('difference', 0.25);

      client.disconnect();
    });
  });

  describe('Redis subscriber setup', () => {
    it('should subscribe to heatmap-update and heatmap-pulse channels', () => {
      const state = getMockState();
      expect(state.subscriberInstance).not.toBeNull();
      const sub = state.subscriberInstance as Record<string, ReturnType<typeof vi.fn>>;
      expect(sub.subscribe).toHaveBeenCalledWith('heatmap-update', 'heatmap-pulse');
    });

    it('should register a message handler on the subscriber', () => {
      const state = getMockState();
      expect(state.messageHandler).not.toBeNull();
      expect(typeof state.messageHandler).toBe('function');
    });
  });

  describe('invalid messages', () => {
    it('should silently skip invalid JSON messages from Redis', async () => {
      const state = getMockState();
      const client = createClient('valid-token');
      client.connect();

      await new Promise<void>((resolve) => {
        client.on('connect', () => resolve());
      });

      // Subscribe
      await new Promise<void>((resolve) => {
        client.once('heatmap-subscribed', () => resolve());
        client.emit('subscribe-heatmap');
      });

      // Send invalid JSON — should not throw or crash
      expect(() => {
        state.messageHandler!('heatmap-update', 'not-valid-json{{{');
      }).not.toThrow();

      // Verify no event was emitted
      const noEvent = await waitForNoEvent(client, 'heatmap-update');
      expect(noEvent).toBe(true);

      client.disconnect();
    });
  });

  describe('HEATMAP_ROOM constant', () => {
    it('should export the room name as heatmap-viewers', () => {
      expect(HEATMAP_ROOM).toBe('heatmap-viewers');
    });
  });
});
