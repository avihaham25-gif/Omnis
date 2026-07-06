import { Server as SocketIOServer, Socket } from 'socket.io';
import { validateSession, getAlias } from '../services/session-manager.js';
import { joinRoom, leaveRoom, getRoomState } from '../services/chat-room-manager.js';
import { redis } from '../redis/index.js';
import { REDIS_KEYS, serialize } from '../redis/index.js';
import type { NumericAlias, ProcessedMessage } from '@omnis/shared';

/**
 * Builds a chat message for direct real-time delivery (no AI mediation).
 */
function buildDirectMessage(content: string, senderAlias: NumericAlias): ProcessedMessage {
  return {
    content: content.trim(),
    senderAlias,
    processingType: 'transformed',
    timestamp: new Date(),
  };
}

/**
 * Registers chat room WebSocket event handlers.
 *
 * Messages are delivered directly from sender to room participants in real time.
 * Room broadcasts use Socket.IO rooms (only participants receive events).
 */
export function registerChatEvents(io: SocketIOServer): void {
  io.on('connection', async (socket: Socket) => {
    const sessionToken = socket.handshake.auth.token as string;

    if (!sessionToken) {
      socket.disconnect(true);
      return;
    }

    const isValid = await validateSession(sessionToken);
    if (!isValid) {
      socket.emit('error', { message: 'Invalid session' });
      socket.disconnect(true);
      return;
    }

    socket.data.sessionToken = sessionToken;

    socket.on('join-room', async (data: { roomId: string }, callback?: (result: unknown) => void) => {
      const { roomId } = data;

      try {
        const result = await joinRoom(roomId, sessionToken);

        if (!result.success) {
          if (callback) callback({ success: false, reason: result.reason });
          return;
        }

        socket.join(roomId);
        socket.data.currentRoomId = roomId;

        const roomState = await getRoomState(roomId);
        io.to(roomId).emit('participant-joined', {
          alias: result.alias,
          participants: roomState?.participants || [],
        });

        if (callback) callback({ success: true, alias: result.alias });
      } catch {
        if (callback) callback({ success: false, reason: 'internal_error' });
      }
    });

    socket.on('leave-room', async (data: { roomId: string }) => {
      const { roomId } = data;

      try {
        const alias = await getAlias(sessionToken, roomId);
        await leaveRoom(roomId, sessionToken);
        socket.leave(roomId);
        io.to(roomId).emit('participant-left', { alias });
      } catch {
        // Silent failure — user is leaving anyway
      }
    });

    /**
     * Event: send-message
     * Delivers the raw message payload to all room members immediately.
     */
    socket.on('send-message', async (data: { roomId: string; content: string; lang?: string }) => {
      const { roomId, content } = data;

      const senderAlias = await getAlias(sessionToken, roomId);
      if (!senderAlias) {
        socket.emit('error', { message: 'Not a participant in this room' });
        return;
      }

      const trimmed = content?.trim();
      if (!trimmed) {
        return;
      }

      socket.emit('message-processing', { roomId, status: 'processing' });

      try {
        const message = buildDirectMessage(trimmed, senderAlias);

        await redis.rpush(REDIS_KEYS.messages(roomId), serialize(message));

        socket.emit('message-processing', { roomId, status: 'complete' });
        io.to(roomId).emit('new-message', { ...message, roomId });
      } catch {
        socket.emit('message-processing', { roomId, status: 'error' });
        socket.emit('error', { message: 'Failed to send message' });
      }
    });

    socket.on('disconnect', async () => {
      const roomId = socket.data.currentRoomId;
      if (roomId) {
        try {
          const alias = await getAlias(sessionToken, roomId);
          await leaveRoom(roomId, sessionToken);
          io.to(roomId).emit('participant-left', { alias });
        } catch {
          // Silent cleanup failure
        }
      }
    });
  });
}
