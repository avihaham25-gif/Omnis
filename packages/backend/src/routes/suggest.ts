import { Router } from 'express';
import { suggestPrompt } from '../services/ai-suggestion.js';

const router = Router();

/**
 * GET /api/suggest/:subTopicId
 * Returns a suggested system prompt for a new room in the given sub-topic.
 * Requires X-Session-Token (room creators need a session).
 */
router.get('/:subTopicId', async (req, res) => {
  try {
    const suggestion = await suggestPrompt(req.params.subTopicId);
    res.json(suggestion);
  } catch {
    res.status(500).json({ error: 'Failed to generate suggestion' });
  }
});

export default router;
