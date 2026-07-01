import { Server as SocketIOServer, Socket } from 'socket.io';
import Redis from 'ioredis';

/**
 * The "heatmap-viewers" Socket.IO room.
 * Only clients that have explicitly joined this room receive heatmap updates.
 * This saves bandwidth — clients in chat rooms don't get heatmap broadcasts.
 */
const HEATMAP_ROOM = 'heatmap-viewers';

/**
 * Registers heatmap real-time event handlers.
 *
 * BANDWIDTH OPTIMIZATION:
 * - Only clients that emit 'subscribe-heatmap' join the heatmap-viewers room
 * - Heatmap updates and pulse events are only broadcast to that room
 * - Clients in chat rooms who aren't viewing the heatmap don't receive these events
 *
 * REAL-TIME DELIVERY:
 * - Listens to Redis Pub/Sub channels: 'heatmap-update' and 'heatmap-pulse'
 * - When a message is published (by triggerHeatmapUpdate or detectConsensusBreach),
 *   it's immediately forwarded to all heatmap-viewers
 */
export function registerHeatmapEvents(io: SocketIOServer): void {
  // Create a dedicated Redis subscriber (can't reuse the main client for Pub/Sub)
  const subscriber = process.env.REDIS_URL
    ? new Redis(process.env.REDIS_URL)
    : new Redis();

  // Subscribe to heatmap channels
  subscriber.subscribe('heatmap-update', 'heatmap-pulse').catch(() => {
    console.error('[Heatmap Events] Failed to subscribe to Redis channels');
  });

  // Forward Redis Pub/Sub messages to Socket.IO heatmap-viewers room
  subscriber.on('message', (channel: string, message: string) => {
    try {
      const data = JSON.parse(message);

      if (channel === 'heatmap-update') {
        // Broadcast heatmap update to viewers only
        io.to(HEATMAP_ROOM).emit('heatmap-update', data);
      } else if (channel === 'heatmap-pulse') {
        // Broadcast pulse event IMMEDIATELY to viewers
        io.to(HEATMAP_ROOM).emit('heatmap-pulse', data);
      }
    } catch {
      // Invalid message — skip
    }
  });

  // Handle client subscriptions
  io.on('connection', (socket: Socket) => {
    /**
     * Event: subscribe-heatmap
     * Client wants to receive real-time heatmap updates.
     * Joins the heatmap-viewers room.
     */
    socket.on('subscribe-heatmap', () => {
      socket.join(HEATMAP_ROOM);
      socket.emit('heatmap-subscribed', { status: 'ok' });
    });

    /**
     * Event: unsubscribe-heatmap
     * Client no longer wants heatmap updates (e.g., navigated to a chat room).
     * Leaves the heatmap-viewers room to save bandwidth.
     */
    socket.on('unsubscribe-heatmap', () => {
      socket.leave(HEATMAP_ROOM);
    });
  });
}

export { HEATMAP_ROOM };
