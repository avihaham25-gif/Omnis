import { Server as SocketIOServer, Socket } from 'socket.io';
import { getAlias } from '../services/session-manager.js';
import { proposeChange, castVote } from '../services/voting-service.js';
import { updateReputation } from '../services/reputation-engine.js';
import { redis } from '../redis/index.js';
import { REDIS_KEYS } from '../redis/index.js';
import type { SystemPrompt, NumericAlias } from '@omnis/shared';

/**
 * Registers voting and reputation WebSocket event handlers.
 * Must be called AFTER chat-events (assumes socket.data.sessionToken is set by
 * the time event handlers fire).
 */
export function registerVotingReputationEvents(io: SocketIOServer): void {
  io.on('connection', (socket: Socket) => {
    /**
     * Event: propose-change
     * A participant proposes a change to the room's system prompt.
     * Broadcasts the proposal to all room members for voting.
     */
    socket.on('propose-change', async (data: { roomId: string; newPrompt: SystemPrompt }, callback?: (result: unknown) => void) => {
      const sessionToken = socket.data.sessionToken as string;
      if (!sessionToken) {
        if (callback) callback({ success: false, error: 'Not authenticated' });
        return;
      }

      const { roomId, newPrompt } = data;

      try {
        const alias = await getAlias(sessionToken, roomId);
        if (!alias) {
          if (callback) callback({ success: false, error: 'Not a participant' });
          return;
        }

        const vote = await proposeChange(roomId, alias, newPrompt);

        // Broadcast proposal to all room members
        io.to(roomId).emit('vote-proposed', {
          voteId: vote.id,
          proposerAlias: vote.proposerAlias,
          proposedPrompt: vote.proposedPrompt,
          status: vote.status,
        });

        if (callback) callback({ success: true, voteId: vote.id });
      } catch (err) {
        if (callback) callback({ success: false, error: err instanceof Error ? err.message : 'Failed to propose change' });
      }
    });

    /**
     * Event: cast-vote
     * A participant votes on an active proposal.
     * Broadcasts the updated vote status to all room members.
     */
    socket.on('cast-vote', async (data: { roomId: string; voteId: string; inFavor: boolean }, callback?: (result: unknown) => void) => {
      const sessionToken = socket.data.sessionToken as string;
      if (!sessionToken) {
        if (callback) callback({ success: false, error: 'Not authenticated' });
        return;
      }

      const { roomId, voteId, inFavor } = data;

      try {
        const alias = await getAlias(sessionToken, roomId);
        if (!alias) {
          if (callback) callback({ success: false, error: 'Not a participant' });
          return;
        }

        const result = await castVote(voteId, alias, inFavor);

        // Broadcast vote result to all room members
        io.to(roomId).emit('vote-update', {
          voteId,
          result,
          voterAlias: alias,
        });

        // If approved, also broadcast the prompt change
        if (result.status === 'approved') {
          io.to(roomId).emit('prompt-changed', {
            newPrompt: result.newPrompt,
          });
        }

        if (callback) callback({ success: true, result });
      } catch (err) {
        if (callback) callback({ success: false, error: err instanceof Error ? err.message : 'Failed to cast vote' });
      }
    });

    /**
     * Event: like-message
     * A participant likes another participant's message.
     * Updates the liked user's reputation and broadcasts the update.
     */
    socket.on('like-message', async (data: { roomId: string; targetAlias: NumericAlias }, callback?: (result: unknown) => void) => {
      const sessionToken = socket.data.sessionToken as string;
      if (!sessionToken) {
        if (callback) callback({ success: false, error: 'Not authenticated' });
        return;
      }

      const { roomId, targetAlias } = data;

      try {
        const myAlias = await getAlias(sessionToken, roomId);
        if (!myAlias) {
          if (callback) callback({ success: false, error: 'Not a participant' });
          return;
        }

        // Cannot like your own messages
        if (myAlias === targetAlias) {
          if (callback) callback({ success: false, error: 'Cannot like own messages' });
          return;
        }

        // Get the target user's session token from alias mapping
        const aliasesKey = REDIS_KEYS.aliases(roomId);
        const allAliases = await redis.hgetall(aliasesKey);

        // Find the session token for the target alias
        let targetSessionToken: string | null = null;
        for (const [token, aliasStr] of Object.entries(allAliases)) {
          if (parseInt(aliasStr, 10) === targetAlias) {
            targetSessionToken = token;
            break;
          }
        }

        if (!targetSessionToken) {
          if (callback) callback({ success: false, error: 'Target user not found' });
          return;
        }

        // Get the sub-topic for reputation context
        const roomKey = REDIS_KEYS.room(roomId);
        const subTopicId = await redis.hget(roomKey, 'subTopicId');

        if (subTopicId) {
          // Update target user's reputation
          await updateReputation(targetSessionToken, {
            type: 'like_received',
            subTopicId,
          });

          // Emit reputation-update to the room — client-side filters by alias
          io.to(roomId).emit('reputation-update', {
            alias: targetAlias,
            event: 'like_received',
          });
        }

        if (callback) callback({ success: true });
      } catch {
        if (callback) callback({ success: false, error: 'Failed to process like' });
      }
    });
  });
}
