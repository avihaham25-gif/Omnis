import { Router } from 'express';
import { createRoom, discoverRooms, getActiveRooms, getRoomState } from '../services/chat-room-manager.js';
import { pool } from '../db/index.js';
import type { SystemPrompt } from '@omnis/shared';

const router = Router();

/**
 * POST /api/rooms/resolve-topic
 * Resolves a super_topic name + sub_topic name into a sub_topic_id.
 * If the sub_topic doesn't exist under that super_topic, creates it.
 * Returns the sub_topic_id for use in room creation.
 *
 * Body: { superTopicName: string, subTopicName: string }
 * Response: { subTopicId: string, superTopicId: string }
 *
 * Fails with 400 if:
 * - superTopicName is not provided or doesn't match a known super_topic
 * - subTopicName is not provided
 */
router.post('/resolve-topic', async (req, res) => {
  const { superTopicName, subTopicName } = req.body as { superTopicName?: string; subTopicName?: string };

  if (!superTopicName || !superTopicName.trim()) {
    res.status(400).json({ error: 'superTopicName is required' });
    return;
  }
  if (!subTopicName || !subTopicName.trim()) {
    res.status(400).json({ error: 'subTopicName is required' });
    return;
  }

  try {
    // Find the super_topic by name
    const superTopicResult = await pool.query<{ id: string }>(
      'SELECT id FROM super_topics WHERE name = $1',
      [superTopicName.trim()]
    );

    if (superTopicResult.rows.length === 0) {
      res.status(400).json({ error: `Super topic "${superTopicName}" not found` });
      return;
    }

    const superTopicId = superTopicResult.rows[0].id;

    // Try to find existing sub_topic under this super_topic
    const existingSubTopic = await pool.query<{ id: string }>(
      'SELECT id FROM sub_topics WHERE super_topic_id = $1 AND name = $2',
      [superTopicId, subTopicName.trim()]
    );

    if (existingSubTopic.rows.length > 0) {
      res.json({ subTopicId: existingSubTopic.rows[0].id, superTopicId });
      return;
    }

    // Create new sub_topic
    const newSubTopic = await pool.query<{ id: string }>(
      'INSERT INTO sub_topics (super_topic_id, name, consensus_level) VALUES ($1, $2, 0.5) RETURNING id',
      [superTopicId, subTopicName.trim()]
    );

    // Initialize consensus_stats for the new sub_topic
    await pool.query(
      "INSERT INTO consensus_stats (sub_topic_id, agreement_percentage, total_reports, position_distribution) VALUES ($1, 50.0, 0, '{}') ON CONFLICT (sub_topic_id) DO NOTHING",
      [newSubTopic.rows[0].id]
    );

    res.json({ subTopicId: newSubTopic.rows[0].id, superTopicId });
  } catch (err) {
    console.error('[resolve-topic] Failed:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Failed to resolve topic' });
  }
});

/**
 * POST /api/rooms
 * Creates a new chat room.
 * Requires X-Session-Token header (enforced by middleware).
 * Body: { subTopicId, systemPrompt }
 */
router.post('/', async (req, res) => {
  const sessionToken = req.headers['x-session-token'] as string;
  const { subTopicId, systemPrompt } = req.body as { subTopicId: string; systemPrompt: SystemPrompt };

  // HARD VALIDATION: sub_topic_id must be explicitly provided and valid
  if (!subTopicId || typeof subTopicId !== 'string' || subTopicId.trim().length === 0) {
    res.status(400).json({ error: 'subTopicId is required — room creation aborted' });
    return;
  }

  // Verify the sub_topic actually exists in the database
  const subTopicCheck = await pool.query('SELECT id FROM sub_topics WHERE id = $1', [subTopicId]);
  if (subTopicCheck.rows.length === 0) {
    res.status(400).json({ error: `subTopicId "${subTopicId}" does not exist — room creation aborted` });
    return;
  }

  const founders = [sessionToken];

  try {
    const room = await createRoom(subTopicId, systemPrompt, founders);
    res.status(201).json(room);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create room' });
  }
});

/**
 * GET /api/rooms/discover
 * Lists all live chat rooms grouped by super-topic for Room Discovery.
 * Requires X-Session-Token header (enforced by middleware).
 */
router.get('/discover', async (_req, res) => {
  try {
    const discovery = await discoverRooms();
    res.json(discovery);
  } catch {
    res.status(500).json({ error: 'Failed to discover rooms' });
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
