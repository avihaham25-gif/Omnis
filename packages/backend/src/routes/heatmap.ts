import { Router } from 'express';
import { getHeatmapState, getSubTopicDetails, getTimelineSnapshot, getTimelineRange } from '../services/heatmap-aggregator.js';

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
 * GET /api/heatmap/timeline/range
 * Returns metadata about available timeline snapshots (earliest, latest, count).
 * PUBLIC: No auth required.
 */
router.get('/timeline/range', async (_req, res) => {
  try {
    const range = await getTimelineRange();
    res.json(range);
  } catch (err) {
    console.error('[Heatmap] Timeline range error:', err);
    res.status(500).json({ error: 'Failed to get timeline range' });
  }
});

/**
 * GET /api/heatmap/timeline/:timestamp
 * Returns the closest timeline snapshot to the given epoch-ms timestamp.
 * PUBLIC: No auth required.
 */
router.get('/timeline/:timestamp', async (req, res) => {
  try {
    const ts = parseInt(req.params.timestamp);
    if (isNaN(ts)) {
      res.status(400).json({ error: 'Invalid timestamp' });
      return;
    }
    const snapshot = await getTimelineSnapshot(ts);
    if (!snapshot) {
      res.status(404).json({ error: 'No snapshot found' });
      return;
    }
    res.json(snapshot);
  } catch (err) {
    console.error('[Heatmap] Timeline snapshot error:', err);
    res.status(500).json({ error: 'Failed to get timeline snapshot' });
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
