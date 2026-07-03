import { Server as SocketIOServer, Socket } from 'socket.io';
import { validateSession, getAlias } from '../services/session-manager.js';
import { joinRoom, leaveRoom, getRoomState } from '../services/chat-room-manager.js';
import { processMessage } from '../services/ai-mediator.js';
import { redis } from '../redis/index.js';
import { REDIS_KEYS, serialize, deserialize } from '../redis/index.js';
import type { NumericAlias, RawMessage, ProcessedMessage, RoomContext, SystemPrompt } from '@omnis/shared';

/**
 * Registers chat room WebSocket event handlers.
 *
 * PRIVACY:
 * - Connections are authenticated via session token (no IP stored)
 * - Messages are processed through AI Mediator before broadcast
 * - No raw message content is ever broadcast to other users
 * - Room broadcasts use Socket.IO rooms (only participants receive events)
 */
export function registerChatEvents(io: SocketIOServer): void {
  io.on('connection', async (socket: Socket) => {
    // Authenticate on connection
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

    // Store session token on socket for later use (NOT logged)
    socket.data.sessionToken = sessionToken;

    /**
     * Event: join-room
     * Client requests to join a chat room.
     * Broadcasts updated participant list to all room members.
     */
    socket.on('join-room', async (data: { roomId: string }, callback?: (result: unknown) => void) => {
      const { roomId } = data;

      try {
        const result = await joinRoom(roomId, sessionToken);

        if (!result.success) {
          if (callback) callback({ success: false, reason: result.reason });
          return;
        }

        // Join the Socket.IO room
        socket.join(roomId);
        socket.data.currentRoomId = roomId;

        // Get updated room state and broadcast to all room members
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

    /**
     * Event: leave-room
     * Client leaves a chat room.
     * Broadcasts updated participant list. If last user, triggers room closure.
     */
    socket.on('leave-room', async (data: { roomId: string }) => {
      const { roomId } = data;

      try {
        const alias = await getAlias(sessionToken, roomId);
        await leaveRoom(roomId, sessionToken);

        // Leave the Socket.IO room
        socket.leave(roomId);

        // Broadcast that someone left
        io.to(roomId).emit('participant-left', { alias });
      } catch {
        // Silent failure — user is leaving anyway
      }
    });

    /**
     * Event: send-message
     * Client sends a message to be processed by AI Mediator.
     * 1. Emits 'message-processing' to sender (shows "processing..." UI)
     * 2. Processes through AI pipeline (detect PII/offensive, transform/rewrite/filter)
     * 3. Broadcasts processed message to all room members
     *
     * PRIVACY: The RAW message is NEVER broadcast. Only the processed version.
     */
    socket.on('send-message', async (data: { roomId: string; content: string; lang?: string }) => {
      const { roomId, content, lang } = data;

      // Get sender's alias in this room
      const senderAlias = await getAlias(sessionToken, roomId);
      if (!senderAlias) {
        socket.emit('error', { message: 'Not a participant in this room' });
        return;
      }

      // Emit processing indicator to sender
      socket.emit('message-processing', { roomId, status: 'processing' });

      try {
        // Build room context for AI processing
        const roomKey = REDIS_KEYS.room(roomId);
        const [systemPromptJson, messagesJson] = await Promise.all([
          redis.hget(roomKey, 'systemPrompt'),
          redis.lrange(REDIS_KEYS.messages(roomId), -10, -1), // Last 10 messages
        ]);

        const systemPrompt: SystemPrompt = systemPromptJson
          ? deserialize<SystemPrompt>(systemPromptJson)
          : { clauses: [] };

        const recentMessages: ProcessedMessage[] = (messagesJson || []).map(
          (m: string) => deserialize<ProcessedMessage>(m)
        );

        const roomContext: RoomContext = {
          subTopicId: (await redis.hget(roomKey, 'subTopicId')) || '',
          systemPrompt,
          recentMessages,
          discussionPhase: recentMessages.length < 5 ? 'opening'
            : recentMessages.length < 20 ? 'development'
            : 'convergence',
        };

        // Process through AI pipeline
        const rawMessage: RawMessage = {
          content,
          roomId,
          senderAlias,
          lang,
        };

        const processed = await processMessage(rawMessage, roomContext);

        // Store processed message in Redis (ephemeral)
        await redis.rpush(REDIS_KEYS.messages(roomId), serialize(processed));

        // Notify sender that processing is complete
        socket.emit('message-processing', { roomId, status: 'complete' });

        // Broadcast processed message to ALL room members (including sender)
        if (processed.processingType !== 'filtered') {
          io.to(roomId).emit('new-message', { ...processed, roomId });
        } else {
          // Only notify sender that their message was filtered
          socket.emit('message-filtered', {
            roomId,
            reason: 'Message contained inappropriate content and was not sent.',
          });
        }
      } catch {
        socket.emit('message-processing', { roomId, status: 'error' });
        socket.emit('error', { message: 'Failed to process message' });
      }
    });

    /**
     * Handle disconnect — clean up room membership
     */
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
