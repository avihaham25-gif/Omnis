import { Router } from 'express';
import { calculateReputation, getSubTopicReputation, getReputationBreakdown } from '../services/reputation-engine.js';

const router = Router();

/**
 * GET /api/reputation
 * Returns the full reputation breakdown for the CURRENT user.
 * Requires X-Session-Token — returns ONLY the requester's own data.
 * SECURITY: No way to request another user's reputation.
 */
router.get('/', async (req, res) => {
  const sessionToken = req.headers['x-session-token'] as string;

  try {
    const breakdown = await getReputationBreakdown(sessionToken);
    // Convert Map to plain object for JSON serialization
    const serializable = {
      ...breakdown,
      bySubTopic: Object.fromEntries(breakdown.bySubTopic),
    };
    res.json(serializable);
  } catch {
    res.status(500).json({ error: 'Failed to get reputation' });
  }
});

/**
 * GET /api/reputation/profile
 * Returns the star profile (5 stars with colors) for the CURRENT user.
 * Requires X-Session-Token.
 */
router.get('/profile', async (req, res) => {
  const sessionToken = req.headers['x-session-token'] as string;

  try {
    const profile = await calculateReputation(sessionToken);
    res.json(profile);
  } catch {
    res.status(500).json({ error: 'Failed to get reputation profile' });
  }
});

/**
 * GET /api/reputation/:subTopicId
 * Returns the reputation for a specific sub-topic for the CURRENT user.
 * Requires X-Session-Token — returns ONLY the requester's own data.
 * SECURITY: The subTopicId is just a topic filter, NOT a user identifier.
 */
router.get('/:subTopicId', async (req, res) => {
  const sessionToken = req.headers['x-session-token'] as string;
  const { subTopicId } = req.params;

  try {
    const rep = await getSubTopicReputation(sessionToken, subTopicId);
    res.json(rep);
  } catch {
    res.status(500).json({ error: 'Failed to get sub-topic reputation' });
  }
});

export default router;
