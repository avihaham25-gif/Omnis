import { Router } from 'express';
import { createRoom, getActiveRooms, getRoomState } from '../services/chat-room-manager.js';
import type { SystemPrompt } from '@omnis/shared';

const router = Router();

/**
 * POST /api/rooms
 * Creates a new chat room.
 * Requires X-Session-Token header (enforced by middleware).
 * Body: { subTopicId, systemPrompt }
 */
router.post('/', async (req, res) => {
  const sessionToken = req.headers['x-session-token'] as string;
  const { subTopicId, systemPrompt } = req.body as { subTopicId: string; systemPrompt: SystemPrompt };
  const founders = [sessionToken]; // Creator is always a founder

  try {
    const room = await createRoom(subTopicId, systemPrompt, founders);
    res.status(201).json(room);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create room' });
  }
});

/**
 * GET /api/rooms/active
 * Gets all active rooms for the current session.
 * Requires X-Session-Token header (enforced by middleware).
 */
router.get('/active', async (req, res) => {
  const sessionToken = req.headers['x-session-token'] as string;

  try {
    const roomIds = await getActiveRooms(sessionToken);
    res.json({ rooms: roomIds });
  } catch {
    res.status(500).json({ error: 'Failed to get active rooms' });
  }
});

/**
 * GET /api/rooms/:id
 * Gets the public state of a room.
 * Requires X-Session-Token header (enforced by middleware).
 * Returns ONLY safe public data (no session tokens).
 */
router.get('/:id', async (req, res) => {
  const roomId = req.params.id;

  try {
    const state = await getRoomState(roomId);
    if (!state) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    res.json(state);
  } catch {
    res.status(500).json({ error: 'Failed to get room state' });
  }
});

export default router;
