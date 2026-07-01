import { Router } from 'express';
import { getHeatmapState, getSubTopicDetails } from '../services/heatmap-aggregator.js';

const router = Router();

/**
 * GET /api/heatmap
 * Returns the full heatmap state for visualization.
 * PUBLIC: No auth required — accessible to any visitor.
 * Returns ONLY aggregated topic-level data.
 */
router.get('/', async (_req, res) => {
  try {
    const state = await getHeatmapState();
    res.json(state);
  } catch {
    res.status(500).json({ error: 'Failed to load heatmap' });
  }
});

/**
 * GET /api/heatmap/:subTopicId
 * Returns hover details for a specific sub-topic.
 * PUBLIC: No auth required.
 * Returns ONLY: consensus %, high-rated user count, max disagreement room ID.
 */
router.get('/:subTopicId', async (req, res) => {
  try {
    const details = await getSubTopicDetails(req.params.subTopicId);
    res.json(details);
  } catch {
    res.status(500).json({ error: 'Failed to load sub-topic details' });
  }
});

export default router;
